<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Customer-facing order. Never includes internal_notes or staff identities. */
class OrderResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $deliveryMinutes = $this->type->value === 'delivery'
            ? ($this->restaurant?->delivery_time_minutes ?? 0) + ($this->zone?->extra_minutes ?? 0)
            : 0;

        return [
            'id' => $this->id,
            'number' => $this->number,
            'tracking_token' => $this->tracking_token,
            'status' => $this->status->value,
            'type' => $this->type->value,
            'payment_method' => $this->payment_method,
            'payment_status' => $this->payment_status->value,
            'customer_name' => $this->customer_name,
            'customer_phone' => $this->customer_phone,
            'delivery_address' => $this->delivery_address,
            'table_number' => $this->table_number,
            'currency' => $this->currency,
            'subtotal' => $this->subtotal,
            'discount_total' => $this->discount_total,
            'delivery_fee' => $this->delivery_fee,
            'tax_total' => $this->tax_total,
            'total' => $this->total,
            'coupon_code' => $this->coupon_code,
            'notes' => $this->notes,
            'scheduled_for' => $this->scheduled_for?->toIso8601String(),
            'placed_at' => $this->placed_at->toIso8601String(),
            'estimated_ready_at' => $this->estimated_ready_at?->toIso8601String(),
            'estimated_delivery_at' => $this->estimated_ready_at && $deliveryMinutes ? $this->estimated_ready_at->copy()->addMinutes($deliveryMinutes)->toIso8601String() : null,
            'cancellation_reason' => $this->cancellation_reason,
            'can_cancel' => $this->status->value === 'pending',
            'checkout_url' => $this->when($this->payment_status->value === 'pending', fn () => $this->payments->first()?->checkout_url),
            'items' => OrderItemResource::collection($this->whenLoaded('items')),
            'timeline' => $this->whenLoaded('statusHistory', fn () => $this->statusHistory->map(fn ($h) => [
                'status' => $h->to_status->value,
                'at' => $h->created_at->toIso8601String(),
            ])),
            'reviewable' => $this->status->value === 'delivered',
        ];
    }
}
