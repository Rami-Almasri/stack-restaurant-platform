<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;

/** Staff view: customer contact, internal notes, driver, payments and full status history. */
class AdminOrderResource extends OrderResource
{
    public function toArray(Request $request): array
    {
        return parent::toArray($request) + [
            'customer_email' => $this->customer_email,
            'user_id' => $this->user_id,
            'priority' => $this->priority,
            'internal_notes' => $this->internal_notes,
            'pricing_breakdown' => $this->pricing_breakdown,
            'driver' => $this->driver ? ['id' => $this->driver->id, 'name' => $this->driver->name, 'phone' => $this->driver->phone] : null,
            'zone' => $this->zone?->name,
            'payments' => $this->whenLoaded('payments', fn () => $this->payments->map(fn ($p) => [
                'provider' => $p->provider, 'status' => $p->status->value, 'amount' => $p->amount,
                'reference' => $p->provider_reference, 'paid_at' => $p->paid_at?->toIso8601String(),
            ])),
            'history' => $this->whenLoaded('statusHistory', fn () => $this->statusHistory->map(fn ($h) => [
                'from' => $h->from_status?->value, 'to' => $h->to_status->value, 'by' => $h->user?->name,
                'note' => $h->note, 'at' => $h->created_at->toIso8601String(),
            ])),
        ];
    }
}
