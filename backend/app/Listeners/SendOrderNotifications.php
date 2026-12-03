<?php

namespace App\Listeners;

use App\Enums\Role;
use App\Events\IngredientStockLow;
use App\Events\OrderPlaced;
use App\Events\OrderStatusChanged;
use App\Events\PaymentCompleted;
use App\Events\PaymentFailed;
use App\Models\Order;
use App\Models\User;
use App\Notifications\OrderUpdateNotification;
use App\Notifications\StaffAlertNotification;
use App\Support\Money;
use Illuminate\Events\Dispatcher;
use Illuminate\Support\Facades\Notification;

/** Fans domain events out to customer + staff notifications. Notifications themselves are queued. */
class SendOrderNotifications
{
    public function placed(OrderPlaced $e): void
    {
        $this->notifyCustomer($e->order, 'placed');
        $this->notifyStaff([Role::Admin, Role::Manager], new StaffAlertNotification('new_order',
            "New order #{$e->order->number} · ".Money::format($e->order->total, $e->order->currency),
            ['order_id' => $e->order->id]));
    }

    public function statusChanged(OrderStatusChanged $e): void
    {
        $this->notifyCustomer($e->order, $e->order->status->value);
    }

    public function paid(PaymentCompleted $e): void
    {
        if ($e->order->payment_method !== 'cash') {
            $this->notifyCustomer($e->order, 'paid');
        }
    }

    public function paymentFailed(PaymentFailed $e): void
    {
        $this->notifyCustomer($e->order, 'payment_failed');
        $this->notifyStaff([Role::Admin, Role::Manager], new StaffAlertNotification('payment_failed',
            "Payment failed for order #{$e->order->number}", ['order_id' => $e->order->id]));
    }

    public function lowStock(IngredientStockLow $e): void
    {
        $i = $e->ingredient;
        $this->notifyStaff([Role::Admin, Role::Manager, Role::Kitchen], new StaffAlertNotification('low_stock',
            "Low stock: {$i->translate('name')} ({$i->stock_quantity} left)", ['ingredient_id' => $i->id]));
    }

    public function subscribe(Dispatcher $events): array
    {
        return [
            OrderPlaced::class => 'placed',
            OrderStatusChanged::class => 'statusChanged',
            PaymentCompleted::class => 'paid',
            PaymentFailed::class => 'paymentFailed',
            IngredientStockLow::class => 'lowStock',
        ];
    }

    private function notifyCustomer(Order $order, string $event): void
    {
        $notification = new OrderUpdateNotification($order, $event);
        if ($order->user_id && ($user = $order->user)) {
            $user->notify($notification);
        } elseif ($order->customer_email) {
            Notification::route('mail', $order->customer_email)
                ->route('whatsapp', $order->customer_phone)
                ->notify($notification);
        }
    }

    /** @param list<Role> $roles */
    private function notifyStaff(array $roles, StaffAlertNotification $notification): void
    {
        $staff = User::whereIn('role', array_map(fn (Role $r) => $r->value, $roles))->get();
        Notification::send($staff, $notification);
    }
}
