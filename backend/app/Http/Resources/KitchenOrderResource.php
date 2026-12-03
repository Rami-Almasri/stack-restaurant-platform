<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** What the kitchen display needs – exact build instructions, nothing financial beyond the total. */
class KitchenOrderResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'number' => $this->number,
            'status' => $this->status->value,
            'type' => $this->type->value,
            'priority' => $this->priority,
            'customer_name' => $this->customer_name,
            'table_number' => $this->table_number,
            'notes' => $this->notes,
            'payment_method' => $this->payment_method,
            'payment_status' => $this->payment_status->value,
            'total' => $this->total,
            'currency' => $this->currency,
            'placed_at' => $this->placed_at->toIso8601String(),
            'scheduled_for' => $this->scheduled_for?->toIso8601String(),
            'estimated_ready_at' => $this->estimated_ready_at?->toIso8601String(),
            'confirmed_at' => $this->confirmed_at?->toIso8601String(),
            'preparing_at' => $this->preparing_at?->toIso8601String(),
            'ready_at' => $this->ready_at?->toIso8601String(),
            'items' => $this->items->map(function ($item) {
                $snap = $item->snapshot ?? [];
                $instructions = fn (array $opts) => array_values(array_map(fn ($o) => [
                    'name' => $o['name'], 'quantity' => $o['quantity'], 'change' => $o['change'], 'step' => $o['step'],
                ], array_filter($opts, fn ($o) => in_array($o['change'], ['added', 'removed', 'extra', 'reduced', 'chosen'], true))));

                return [
                    'id' => $item->id,
                    'quantity' => $item->quantity,
                    'name' => $item->product_name,
                    'notes' => $item->notes,
                    'instructions' => $instructions($snap['options'] ?? []),
                    'layers' => array_map(fn ($l) => $l['name'].($l['quantity'] > 1 ? ' ×'.$l['quantity'] : ''), $snap['layers'] ?? []),
                    'slots' => array_map(fn ($s) => [
                        'name' => $s['slot']['name'] ?? '', 'product_name' => $s['product']['name'] ?? '',
                        'instructions' => $instructions($s['options'] ?? []),
                    ], $snap['slots'] ?? []),
                ];
            })->values(),
        ];
    }
}
