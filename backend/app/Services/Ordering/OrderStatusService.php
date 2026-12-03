<?php

namespace App\Services\Ordering;

use App\Enums\OrderStatus;
use App\Enums\OrderType;
use App\Enums\PaymentStatus;
use App\Enums\Role;
use App\Events\OrderStatusChanged;
use App\Exceptions\DomainException;
use App\Models\Coupon;
use App\Models\CouponRedemption;
use App\Models\Order;
use App\Models\OrderStatusHistory;
use App\Models\User;
use App\Services\Payments\PaymentManager;
use Illuminate\Support\Facades\DB;

/**
 * The only place an order's status changes. Enforces the state machine (OrderStatus::transitions),
 * who may perform each transition, and the side effects (stock/coupon release, cash settlement).
 */
class OrderStatusService
{
    public function __construct(
        private readonly InventoryService $inventory,
        private readonly PaymentManager $payments,
    ) {}

    public function transition(Order $order, OrderStatus $to, ?User $actor, ?string $note = null): Order
    {
        $this->authorizeActor($order, $to, $actor);

        $order = DB::transaction(function () use ($order, $to, $actor, $note) {
            /** @var Order $locked */
            $locked = Order::whereKey($order->id)->lockForUpdate()->firstOrFail();
            $from = $locked->status;

            if (! $from->canTransitionTo($to) || ! $this->fitsOrderType($locked, $to)) {
                throw new DomainException(
                    __('checkout.status_transition', ['from' => $from->value, 'to' => $to->value]),
                    'invalid_transition', 409
                );
            }
            if ($to === OrderStatus::Confirmed && $this->payments->requiresPrepayment($locked) && $locked->payment_status !== PaymentStatus::Paid) {
                throw new DomainException('Online payment has not been received yet.', 'payment_pending', 409);
            }

            $locked->status = $to;
            if ($column = $to->timestampColumn()) {
                $locked->{$column} = now();
            }
            if ($to->isVoid() && $note) {
                $locked->cancellation_reason = mb_substr($note, 0, 255);
            }
            if ($to === OrderStatus::Delivered && $locked->payment_method === 'cash') {
                $this->payments->gateway('cash')->markPaid($locked);
            }
            $locked->save();

            if ($to->isVoid()) {
                $this->inventory->release($locked);
                $this->releaseCoupon($locked);
            }

            OrderStatusHistory::create([
                'order_id' => $locked->id,
                'from_status' => $from,
                'to_status' => $to,
                'user_id' => $actor?->id,
                'note' => $note ? mb_substr($note, 0, 255) : null,
            ]);

            return $locked;
        });

        OrderStatusChanged::dispatch($order);

        return $order;
    }

    private function fitsOrderType(Order $order, OrderStatus $to): bool
    {
        return ! ($to === OrderStatus::OutForDelivery && $order->type !== OrderType::Delivery);
    }

    private function authorizeActor(Order $order, OrderStatus $to, ?User $actor): void
    {
        $role = $actor?->role;
        $allowed = match (true) {
            $role === null => false,
            $role === Role::Customer => $to === OrderStatus::Cancelled
                && $order->user_id === $actor->id && $order->status === OrderStatus::Pending,
            $role === Role::Driver => $order->driver_id === $actor->id
                && in_array($to, [OrderStatus::OutForDelivery, OrderStatus::Delivered], true),
            $to === OrderStatus::Refunded => $actor->hasPermission('orders.manage'),
            default => $actor->hasPermission('orders.update_status'),
        };

        if (! $allowed) {
            throw new DomainException('You are not allowed to change this order.', 'forbidden', 403);
        }
    }

    private function releaseCoupon(Order $order): void
    {
        if (! $order->coupon_id) {
            return;
        }
        $deleted = CouponRedemption::where('coupon_id', $order->coupon_id)->where('order_id', $order->id)->delete();
        if ($deleted) {
            Coupon::whereKey($order->coupon_id)->where('used_count', '>', 0)->decrement('used_count');
        }
    }
}
