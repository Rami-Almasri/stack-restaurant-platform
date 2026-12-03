<?php

namespace App\Services\Ordering;

use App\Enums\OrderType;
use App\Exceptions\ConfigurationException;
use App\Exceptions\DomainException;
use App\Models\DeliveryZone;
use App\Models\Restaurant;
use App\Models\User;
use App\Services\Builder\ConfigurationResolver;
use App\Services\Builder\ProductLoader;
use App\Services\Pricing\CouponResult;
use App\Services\Pricing\CouponService;
use App\Services\Pricing\OrderTotals;
use App\Services\Pricing\PricedLine;
use App\Services\Restaurant\DeliveryService;

/**
 * Single source of truth for "what does this basket cost". Used by the cart summary, the
 * checkout quote endpoint and order placement, so the number a customer sees before paying is
 * produced by exactly the same code that charges them.
 */
class CheckoutCalculator
{
    public function __construct(
        private readonly ConfigurationResolver $resolver,
        private readonly ProductLoader $loader,
        private readonly CouponService $coupons,
        private readonly DeliveryService $delivery,
    ) {}

    /**
     * @param  list<array{product_id:int, quantity:int, configuration:?array, notes?:?string, cart_item_id?:?int}>  $items
     * @param  array{type?:?string, zone_id?:?int, latitude?:?float, longitude?:?float, coupon_code?:?string, phone?:?string}  $context
     * @param  bool  $strict  throw on any problem (order placement) vs. report issues (cart display)
     */
    public function calculate(Restaurant $restaurant, array $items, array $context, ?User $user, bool $strict): CheckoutQuote
    {
        if ($items === []) {
            throw new DomainException(__('checkout.cart_empty'), 'cart_empty');
        }

        $products = $this->loader->loadMany(array_column($items, 'product_id'), $restaurant->id);
        $lines = [];
        $itemIssues = [];

        foreach ($items as $index => $item) {
            $product = $products->get($item['product_id']);
            if (! $product) {
                $itemIssues[$index] = [['code' => 'product_unavailable', 'message' => __('builder.option_unknown'), 'option_id' => null]];

                continue;
            }
            $qty = max(1, (int) $item['quantity']);
            $resolved = $this->resolver->resolve($product, $item['configuration'] ?? null, $qty);
            if (! $resolved->isValid()) {
                $itemIssues[$index] = $resolved->issues;
            }
            $lines[$index] = new PricedLine($resolved, $qty, $item['notes'] ?? null, $item['cart_item_id'] ?? null);
        }

        if ($strict && $itemIssues !== []) {
            throw new ConfigurationException(array_merge(...array_values($itemIssues)));
        }

        $type = isset($context['type']) ? OrderType::tryFrom((string) $context['type']) : null;
        $valid = array_values(array_filter($lines, fn ($l, $i) => ! isset($itemIssues[$i]), ARRAY_FILTER_USE_BOTH));
        $subtotal = array_sum(array_map(fn (PricedLine $l) => $l->total(), $valid));

        // ── Coupon ──
        $couponResult = null;
        $couponError = null;
        if (! empty($context['coupon_code'])) {
            try {
                $coupon = $this->coupons->find($restaurant, $context['coupon_code']);
                $couponResult = $this->coupons->evaluate($coupon, $valid, $user, $context['phone'] ?? $user?->phone, $type, $restaurant->currency);
            } catch (DomainException $e) {
                if ($strict) {
                    throw $e;
                }
                $couponError = ['code' => $e->errorCode, 'message' => $e->getMessage()];
            }
        }

        // ── Delivery ──
        $zone = null;
        $deliveryFee = 0;
        $deliveryError = null;
        if ($type === OrderType::Delivery) {
            try {
                $zone = $this->delivery->resolveZone($restaurant, $context['zone_id'] ?? null, $context['latitude'] ?? null, $context['longitude'] ?? null);
                $deliveryFee = $this->delivery->fee($zone, $subtotal);
            } catch (DomainException $e) {
                if ($strict) {
                    throw $e;
                }
                $deliveryError = ['code' => $e->errorCode, 'message' => $e->getMessage()];
            }
        }

        $deliveryDiscount = $couponResult?->freeDelivery ? $deliveryFee : 0;
        $totals = OrderTotals::calculate($restaurant, $subtotal, $couponResult?->discount ?? 0, $deliveryFee, $deliveryDiscount);

        $minimum = max($restaurant->min_order_amount, $zone?->min_order_amount ?? 0);

        return new CheckoutQuote(
            lines: $lines,
            itemIssues: $itemIssues,
            totals: $totals,
            coupon: $couponResult,
            couponError: $couponError,
            zone: $zone,
            deliveryError: $deliveryError,
            minimumOrder: $minimum,
            type: $type,
        );
    }
}
