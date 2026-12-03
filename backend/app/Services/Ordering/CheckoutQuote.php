<?php

namespace App\Services\Ordering;

use App\Enums\OrderType;
use App\Models\DeliveryZone;
use App\Services\Pricing\CouponResult;
use App\Services\Pricing\OrderTotals;
use App\Services\Pricing\PricedLine;

final class CheckoutQuote
{
    /**
     * @param  array<int, PricedLine>  $lines
     * @param  array<int, list<array>>  $itemIssues
     */
    public function __construct(
        public readonly array $lines,
        public readonly array $itemIssues,
        public readonly OrderTotals $totals,
        public readonly ?CouponResult $coupon,
        public readonly ?array $couponError,
        public readonly ?DeliveryZone $zone,
        public readonly ?array $deliveryError,
        public readonly int $minimumOrder,
        public readonly ?OrderType $type,
    ) {}

    public function meetsMinimum(): bool
    {
        return $this->totals->subtotal >= $this->minimumOrder;
    }

    public function toArray(): array
    {
        return [
            'totals' => $this->totals->toArray(),
            'minimum_order' => $this->minimumOrder,
            'meets_minimum' => $this->meetsMinimum(),
            'coupon' => $this->coupon ? [
                'code' => $this->coupon->coupon->code,
                'type' => $this->coupon->coupon->type->value,
                'description' => $this->coupon->coupon->translate('description'),
                'discount' => $this->coupon->discount,
                'free_delivery' => $this->coupon->freeDelivery,
            ] : null,
            'coupon_error' => $this->couponError,
            'delivery_zone' => $this->zone ? ['id' => $this->zone->id, 'name' => $this->zone->name, 'fee' => $this->zone->fee] : null,
            'delivery_error' => $this->deliveryError,
        ];
    }
}
