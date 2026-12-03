<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Order line built ONLY from the stored snapshot – current catalog values are never consulted. */
class OrderItemResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $snap = $this->snapshot ?? [];

        return [
            'id' => $this->id,
            'product_id' => $this->product_id,
            'product_name' => $this->product_name,
            'product_slug' => $this->product_slug,
            'quantity' => $this->quantity,
            'base_price' => $this->base_price,
            'options_price' => $this->options_price,
            'unit_price' => $this->unit_price,
            'line_total' => $this->line_total,
            'calories' => $this->calories,
            'notes' => $this->notes,
            'configuration' => $this->configuration,
            'layout' => $snap['product']['layout'] ?? 'plate',
            'changes' => array_values(array_filter($snap['options'] ?? [], fn ($o) => in_array($o['change'], ['added', 'removed', 'extra', 'reduced', 'chosen'], true))),
            'options' => $snap['options'] ?? [],
            'layers' => $snap['layers'] ?? [],
            'slots' => array_map(fn ($s) => [
                'name' => $s['slot']['name'] ?? '',
                'product_name' => $s['product']['name'] ?? '',
                'changes' => array_values(array_filter($s['options'] ?? [], fn ($o) => in_array($o['change'], ['added', 'removed', 'extra', 'reduced', 'chosen'], true))),
                'layers' => $s['layers'] ?? [],
            ], $snap['slots'] ?? []),
            'allergens' => $snap['allergens'] ?? [],
        ];
    }
}
