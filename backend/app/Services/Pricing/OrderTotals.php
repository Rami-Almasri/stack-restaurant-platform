<?php

namespace App\Services\Pricing;

use App\Models\Restaurant;
use App\Support\Money;

/**
 * Final money breakdown. All values are integer minor units.
 *
 *   subtotal        Σ line totals (base + options) × qty
 * − discount        coupon discount (never more than subtotal)
 * + delivery_fee    after free-delivery coupons / thresholds
 * + tax             exclusive: added on top; inclusive: already contained in prices (reported only)
 * = total
 */
final class OrderTotals
{
    public function __construct(
        public readonly int $subtotal,
        public readonly int $discount,
        public readonly int $deliveryFee,
        public readonly int $deliveryDiscount,
        public readonly int $tax,
        public readonly int $total,
        public readonly int $taxRateBps,
        public readonly bool $taxInclusive,
    ) {}

    public static function calculate(Restaurant $restaurant, int $subtotal, int $discount, int $deliveryFee, int $deliveryDiscount = 0): self
    {
        $discount = max(0, min($discount, $subtotal));
        $fee = max(0, $deliveryFee - $deliveryDiscount);
        $rate = (int) $restaurant->tax_rate_bps;
        $inclusive = (bool) $restaurant->tax_inclusive;

        $taxable = $subtotal - $discount + ((bool) $restaurant->tax_on_delivery ? $fee : 0);
        if ($inclusive) {
            $tax = (int) round($taxable * $rate / (10000 + $rate), 0, PHP_ROUND_HALF_UP);
            $total = $subtotal - $discount + $fee;
        } else {
            $tax = Money::percentOf($taxable, $rate);
            $total = $subtotal - $discount + $fee + $tax;
        }

        return new self($subtotal, $discount, $fee, $deliveryDiscount, $tax, $total, $rate, $inclusive);
    }

    public function toArray(): array
    {
        return [
            'subtotal' => $this->subtotal,
            'discount' => $this->discount,
            'delivery_fee' => $this->deliveryFee,
            'delivery_discount' => $this->deliveryDiscount,
            'tax' => $this->tax,
            'tax_rate_bps' => $this->taxRateBps,
            'tax_inclusive' => $this->taxInclusive,
            'total' => $this->total,
        ];
    }
}
