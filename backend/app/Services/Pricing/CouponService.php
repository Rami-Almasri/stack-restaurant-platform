<?php

namespace App\Services\Pricing;

use App\Enums\CouponType;
use App\Enums\OrderStatus;
use App\Enums\OrderType;
use App\Exceptions\DomainException;
use App\Models\Coupon;
use App\Models\CouponRedemption;
use App\Models\Order;
use App\Models\Restaurant;
use App\Models\User;
use App\Support\Money;

/**
 * Coupon validation and discount calculation. Every check runs server-side; the client only
 * ever sends the code. Usage counters are re-checked under a row lock when the order is placed.
 */
class CouponService
{
    public function find(Restaurant $restaurant, string $code): Coupon
    {
        $coupon = Coupon::where('restaurant_id', $restaurant->id)
            ->where('code', strtoupper(trim($code)))
            ->first();

        if (! $coupon) {
            throw $this->fail('not_found');
        }

        return $coupon;
    }

    /**
     * @param  list<PricedLine>  $lines
     */
    public function evaluate(Coupon $coupon, array $lines, ?User $user, ?string $phone, ?OrderType $type, string $currency): CouponResult
    {
        $now = now();
        if (! $coupon->is_active) {
            throw $this->fail('inactive');
        }
        if ($coupon->starts_at && $coupon->starts_at->isAfter($now)) {
            throw $this->fail('not_started');
        }
        if ($coupon->ends_at && $coupon->ends_at->isBefore($now)) {
            throw $this->fail('expired');
        }
        if ($coupon->usage_limit !== null && $coupon->used_count >= $coupon->usage_limit) {
            throw $this->fail('usage_limit');
        }

        // Identity-based checks need a customer (account or phone). In the cart a guest may not
        // have entered a phone yet; the checks then run at order placement, where phone is required.
        $identified = $user !== null || filled($phone);
        if ($identified && $coupon->per_customer_limit !== null) {
            $used = CouponRedemption::where('coupon_id', $coupon->id)
                ->where(fn ($q) => $user ? $q->where('user_id', $user->id) : $q->where('customer_phone', $phone))
                ->count();
            if ($used >= $coupon->per_customer_limit) {
                throw $this->fail('customer_limit');
            }
        }
        if ($identified && $coupon->first_order_only) {
            $previous = Order::query()
                ->where('restaurant_id', $coupon->restaurant_id)
                ->whereNotIn('status', [OrderStatus::Cancelled->value, OrderStatus::Rejected->value])
                ->where(fn ($q) => $user ? $q->where('user_id', $user->id) : $q->where('customer_phone', $phone))
                ->exists();
            if ($previous) {
                throw $this->fail('first_order_only');
            }
        }

        $subtotal = array_sum(array_map(fn (PricedLine $l) => $l->total(), $lines));
        if ($subtotal < $coupon->min_order_amount) {
            throw $this->fail('min_order', ['amount' => Money::format($coupon->min_order_amount, $currency)]);
        }

        $eligible = array_values(array_filter($lines, fn (PricedLine $l) => $this->isEligible($coupon, $l)));
        $eligibleSubtotal = array_sum(array_map(fn (PricedLine $l) => $l->total(), $eligible));

        $discount = 0;
        $freeDelivery = false;

        switch ($coupon->type) {
            case CouponType::Percent:
                $discount = Money::percentOf($eligibleSubtotal, $coupon->value);
                break;
            case CouponType::Fixed:
                $discount = min($coupon->value, $eligibleSubtotal);
                break;
            case CouponType::FreeDelivery:
                if ($type !== null && $type !== OrderType::Delivery) {
                    throw $this->fail('delivery_only');
                }
                $freeDelivery = true;
                break;
            case CouponType::FreeIngredient:
                $discount = $this->freeIngredientDiscount($coupon, $eligible);
                break;
            case CouponType::BuyXGetY:
                $discount = $this->buyXGetYDiscount($coupon, $eligible);
                break;
        }

        if (! $freeDelivery && $discount <= 0) {
            throw $this->fail('not_eligible');
        }
        if ($coupon->max_discount !== null) {
            $discount = min($discount, $coupon->max_discount);
        }

        return new CouponResult($coupon, min($discount, $subtotal), $freeDelivery);
    }

    private function isEligible(Coupon $coupon, PricedLine $line): bool
    {
        $products = $coupon->eligible_product_ids ?? [];
        $categories = $coupon->eligible_category_ids ?? [];
        if ($products === [] && $categories === []) {
            return true;
        }

        return in_array($line->productId(), $products, true) || in_array($line->categoryId(), $categories, true);
    }

    /** One unit of the configured ingredient is free on each eligible item. */
    private function freeIngredientDiscount(Coupon $coupon, array $lines): int
    {
        $discount = 0;
        foreach ($lines as $line) {
            foreach ($line->item->lines as $opt) {
                if ($opt['ingredient_id'] === $coupon->free_ingredient_id && $opt['charged_quantity'] > 0) {
                    $discount += min($opt['unit_price'], $opt['total_price']) * $line->quantity;
                }
            }
        }

        return $discount;
    }

    /** Buy X get Y: in each group of X+Y eligible units (most expensive first) the cheapest Y are free. */
    private function buyXGetYDiscount(Coupon $coupon, array $lines): int
    {
        $x = max(1, (int) $coupon->buy_quantity);
        $y = max(1, (int) $coupon->get_quantity);
        $units = [];
        foreach ($lines as $line) {
            for ($i = 0; $i < $line->quantity; $i++) {
                $units[] = $line->unitPrice();
            }
        }
        rsort($units);
        $discount = 0;
        foreach (array_chunk($units, $x + $y) as $chunk) {
            if (count($chunk) === $x + $y) {
                $discount += array_sum(array_slice($chunk, $x));
            }
        }

        return $discount;
    }

    private function fail(string $reason, array $replace = []): DomainException
    {
        return new DomainException(__('coupon.'.$reason, $replace), 'coupon_'.$reason);
    }
}
