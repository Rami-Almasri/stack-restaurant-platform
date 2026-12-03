<?php

namespace App\Services\Pricing;

use App\Models\Coupon;

final class CouponResult
{
    public function __construct(
        public readonly Coupon $coupon,
        public readonly int $discount,
        public readonly bool $freeDelivery = false,
    ) {}
}
