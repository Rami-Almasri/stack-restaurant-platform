<?php

namespace App\Services\Ordering;

use App\Enums\OrderStatus;
use App\Enums\OrderType;
use App\Enums\PaymentStatus;
use App\Events\OrderPlaced;
use App\Exceptions\DomainException;
use App\Models\Address;
use App\Models\Cart;
use App\Models\Coupon;
use App\Models\CouponRedemption;
use App\Models\DiningTable;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderItemOption;
use App\Models\OrderStatusHistory;
use App\Models\Restaurant;
use App\Models\User;
use App\Services\Payments\PaymentManager;
use App\Services\Pricing\PricedLine;
use App\Services\Restaurant\OpeningHoursService;
use App\Support\Money;
use Carbon\CarbonImmutable;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class OrderService
{
    private const QUEUE_MINUTES_PER_ACTIVE_ORDER = 2;
    private const MAX_QUEUE_MINUTES = 30;
    private const FIRST_ORDER_NUMBER = 1001;

    public function __construct(
        private readonly CheckoutCalculator $calculator,
        private readonly InventoryService $inventory,
        private readonly OpeningHoursService $hours,
        private readonly PaymentManager $payments,
    ) {}

    /**
     * Place an order from a cart. Everything that costs money is recalculated here; any totals the
     * client may have sent are ignored by design.
     *
     * @param  array<string,mixed>  $data  validated PlaceOrderRequest payload
     * @return array{order: Order, created: bool}
     */
    public function place(Restaurant $restaurant, Cart $cart, array $data, ?User $user, string $idempotencyKey): array
    {
        // Idempotency fast path: same key → same order, no second charge.
        if ($existing = $this->findByIdempotencyKey($restaurant, $idempotencyKey, $user)) {
            return ['order' => $existing, 'created' => false];
        }

        $type = OrderType::from($data['type']);
        $this->assertOrderable($restaurant, $type, $data);
        $scheduledFor = $this->resolveSchedule($restaurant, $data['scheduled_for'] ?? null);

        [$address, $lat, $lng] = $this->resolveAddress($type, $data, $user);
        $table = $this->resolveTable($restaurant, $type, $data['table_token'] ?? null);

        $items = $cart->items->where('saved_for_later', false)->map(fn ($i) => [
            'product_id' => $i->product_id,
            'quantity' => $i->quantity,
            'configuration' => $i->configuration,
            'notes' => $i->notes,
            'cart_item_id' => $i->id,
        ])->values()->all();

        $quote = $this->calculator->calculate($restaurant, $items, [
            'type' => $type->value,
            'zone_id' => $data['delivery_zone_id'] ?? null,
            'latitude' => $lat,
            'longitude' => $lng,
            'coupon_code' => $data['coupon_code'] ?? $cart->coupon_code,
            'phone' => $data['customer_phone'],
        ], $user, strict: true);

        if (! $quote->meetsMinimum()) {
            throw new DomainException(__('checkout.min_order', ['amount' => Money::format($quote->minimumOrder, $restaurant->currency)]), 'min_order');
        }

        $orderMoment = $scheduledFor ?? $this->hours->localNow($restaurant);
        foreach ($quote->lines as $line) {
            if (! $line->item->product->isAvailableAt($orderMoment->setTimezone($restaurant->timezone))) {
                throw new DomainException(__('checkout.product_unavailable_now', ['product' => $line->item->product->translate('name')]), 'product_unavailable');
            }
        }

        $paymentMethod = $data['payment_method'];
        $gateway = $this->payments->gateway($paymentMethod);

        try {
            $order = DB::transaction(function () use ($restaurant, $cart, $data, $user, $idempotencyKey, $type, $scheduledFor, $address, $table, $quote, $paymentMethod, $gateway) {
                // Serialise order numbering per restaurant.
                Restaurant::whereKey($restaurant->id)->lockForUpdate()->first();
                $last = (int) Order::where('restaurant_id', $restaurant->id)->orderByDesc('id')->value('number');
                $number = max(self::FIRST_ORDER_NUMBER, $last + 1);

                $coupon = $quote->coupon ? $this->lockAndRecheckCoupon($quote->coupon->coupon) : null;

                $order = new Order;
                $order->forceFill([
                    'restaurant_id' => $restaurant->id,
                    'user_id' => $user?->id,
                    'number' => (string) $number,
                    'tracking_token' => (string) Str::uuid(),
                    'idempotency_key' => $idempotencyKey,
                    'status' => OrderStatus::Pending,
                    'type' => $type,
                    'payment_method' => $paymentMethod,
                    'payment_status' => PaymentStatus::Pending,
                    'customer_name' => $data['customer_name'],
                    'customer_phone' => $data['customer_phone'],
                    'customer_email' => $data['customer_email'] ?? $user?->email,
                    'delivery_address' => $address,
                    'delivery_zone_id' => $quote->zone?->id,
                    'dining_table_id' => $table?->id,
                    'table_number' => $table?->number,
                    'coupon_id' => $coupon?->id,
                    'coupon_code' => $coupon?->code,
                    'currency' => $restaurant->currency,
                    'subtotal' => $quote->totals->subtotal,
                    'discount_total' => $quote->totals->discount,
                    'delivery_fee' => $quote->totals->deliveryFee,
                    'tax_total' => $quote->totals->tax,
                    'total' => $quote->totals->total,
                    'pricing_breakdown' => $quote->toArray(),
                    'notes' => $data['notes'] ?? null,
                    'scheduled_for' => $scheduledFor?->utc(),
                    'estimated_ready_at' => $this->estimateReady($restaurant, $quote->lines, $scheduledFor),
                    'placed_at' => now(),
                ])->save();

                foreach ($quote->lines as $line) {
                    $this->createItem($order, $line);
                }

                if ($coupon) {
                    $coupon->increment('used_count');
                    CouponRedemption::create([
                        'coupon_id' => $coupon->id, 'order_id' => $order->id, 'user_id' => $user?->id,
                        'customer_phone' => $data['customer_phone'], 'amount' => $quote->totals->discount + $quote->totals->deliveryDiscount,
                    ]);
                }

                $this->inventory->consume($order, $this->inventory->requiredPortions($quote->lines));

                OrderStatusHistory::create(['order_id' => $order->id, 'from_status' => null, 'to_status' => OrderStatus::Pending, 'user_id' => $user?->id]);

                $gateway->createPaymentRecord($order);

                // Ordered items leave the cart; "saved for later" items stay.
                $cart->items()->where('saved_for_later', false)->delete();
                $cart->forceFill(['coupon_code' => null, 'converted_at' => now()])->save();

                return $order;
            });
        } catch (UniqueConstraintViolationException $e) {
            // A concurrent request with the same idempotency key won the race.
            if ($existing = $this->findByIdempotencyKey($restaurant, $idempotencyKey, $user)) {
                return ['order' => $existing, 'created' => false];
            }
            throw $e;
        }

        OrderPlaced::dispatch($order);

        return ['order' => $order, 'created' => true];
    }

    public function findByIdempotencyKey(Restaurant $restaurant, string $key, ?User $user): ?Order
    {
        $order = Order::where('restaurant_id', $restaurant->id)->where('idempotency_key', $key)->first();
        if ($order && $order->user_id !== $user?->id) {
            // Keys are client-generated; never leak another customer's order through a reused key.
            throw new DomainException('Duplicate request key.', 'idempotency_conflict', 409);
        }

        return $order;
    }

    private function assertOrderable(Restaurant $restaurant, OrderType $type, array $data): void
    {
        if (! $restaurant->accepting_orders) {
            throw new DomainException(__('checkout.not_accepting'), 'not_accepting', 409);
        }
        $enabled = match ($type) {
            OrderType::Delivery => $restaurant->delivery_enabled,
            OrderType::Pickup => $restaurant->pickup_enabled,
            OrderType::DineIn => $restaurant->dine_in_enabled,
        };
        if (! $enabled) {
            throw new DomainException(__('checkout.type_disabled'), 'type_disabled');
        }
        if (empty($data['scheduled_for']) && ! $this->hours->isOpenNow($restaurant)) {
            throw new DomainException(__('checkout.restaurant_closed'), 'restaurant_closed', 409);
        }
    }

    private function resolveSchedule(Restaurant $restaurant, ?string $value): ?CarbonImmutable
    {
        if (! $value) {
            return null;
        }
        if (! $restaurant->scheduling_enabled) {
            throw new DomainException(__('checkout.scheduling_disabled'), 'scheduling_disabled');
        }
        $at = CarbonImmutable::parse($value)->setTimezone($restaurant->timezone);
        $earliest = $this->hours->localNow($restaurant)->addMinutes($restaurant->prep_time_minutes);
        $latest = $this->hours->localNow($restaurant)->addDays($restaurant->max_schedule_days)->endOfDay();
        if ($at->lessThan($earliest) || $at->greaterThan($latest) || ! $this->hours->isOpenAt($restaurant, $at)) {
            throw new DomainException(__('checkout.schedule_invalid'), 'schedule_invalid');
        }

        return $at;
    }

    /** @return array{0: ?array, 1: ?float, 2: ?float} */
    private function resolveAddress(OrderType $type, array $data, ?User $user): array
    {
        if ($type !== OrderType::Delivery) {
            return [null, null, null];
        }
        if (! empty($data['address_id'])) {
            if (! $user) {
                throw new DomainException(__('checkout.address_required'), 'address_required');
            }
            /** @var Address $address */
            $address = $user->addresses()->whereKey($data['address_id'])->first();
            if (! $address) {
                throw new DomainException(__('checkout.address_required'), 'address_required');
            }
            $snapshot = $address->toSnapshot();
        } elseif (! empty($data['address'])) {
            $snapshot = $data['address'];
        } else {
            throw new DomainException(__('checkout.address_required'), 'address_required');
        }

        return [$snapshot, $snapshot['latitude'] ?? null, $snapshot['longitude'] ?? null];
    }

    private function resolveTable(Restaurant $restaurant, OrderType $type, ?string $token): ?DiningTable
    {
        if ($type !== OrderType::DineIn) {
            return null;
        }
        $table = $token ? DiningTable::where('restaurant_id', $restaurant->id)->where('qr_token', $token)->where('is_active', true)->first() : null;
        if (! $table) {
            throw new DomainException(__('checkout.table_invalid'), 'table_invalid');
        }

        return $table;
    }

    private function lockAndRecheckCoupon(Coupon $coupon): Coupon
    {
        $locked = Coupon::whereKey($coupon->id)->lockForUpdate()->firstOrFail();
        if ($locked->usage_limit !== null && $locked->used_count >= $locked->usage_limit) {
            throw new DomainException(__('coupon.usage_limit'), 'coupon_usage_limit');
        }

        return $locked;
    }

    /** ETA = start + longest item prep (or restaurant default) + current kitchen queue. */
    private function estimateReady(Restaurant $restaurant, array $lines, ?CarbonImmutable $scheduledFor): CarbonImmutable
    {
        if ($scheduledFor) {
            return $scheduledFor->utc();
        }
        $prep = max($restaurant->prep_time_minutes, ...array_map(fn (PricedLine $l) => (int) $l->item->product->prep_time_minutes, $lines));
        $active = Order::where('restaurant_id', $restaurant->id)
            ->whereIn('status', [OrderStatus::Pending->value, OrderStatus::Confirmed->value, OrderStatus::Preparing->value])
            ->count();
        $queue = min(self::MAX_QUEUE_MINUTES, $active * self::QUEUE_MINUTES_PER_ACTIVE_ORDER);

        return CarbonImmutable::now()->addMinutes($prep + $queue);
    }

    public function createItem(Order $order, PricedLine $line): void
    {
        $resolved = $line->item;
        $item = new OrderItem;
        $item->forceFill([
            'order_id' => $order->id,
            'product_id' => $resolved->product->id,
            'product_name' => $resolved->product->translate('name'),
            'product_slug' => $resolved->product->slug,
            'product_config_version' => $resolved->product->config_version,
            'base_price' => $resolved->basePrice,
            'options_price' => $resolved->optionsPrice,
            'unit_price' => $resolved->unitPrice(),
            'quantity' => $line->quantity,
            'line_total' => $line->total(),
            'calories' => $resolved->nutrition['calories'],
            'configuration' => $resolved->normalizedConfiguration,
            'snapshot' => $resolved->toSnapshot(),
            'notes' => $line->notes,
        ])->save();

        $rows = [];
        foreach ($resolved->selectedLines() as $l) {
            $rows[] = [
                'order_item_id' => $item->id,
                'product_option_id' => $l['option_id'],
                'ingredient_id' => $l['ingredient_id'],
                'group_step' => $l['step'],
                'name' => $l['name'],
                'quantity' => $l['quantity'],
                'default_quantity' => $l['default_quantity'],
                'unit_price' => $l['unit_price'],
                'total_price' => $l['total_price'],
                'change' => $l['change'],
            ];
        }
        if ($rows) {
            OrderItemOption::insert($rows);
        }
    }
}
