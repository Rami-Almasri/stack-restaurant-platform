<?php

namespace App\Services\Builder;

use App\Models\Product;

/**
 * Result of resolving a configuration against a product. Immutable value object.
 *
 * @phpstan-type Line array{
 *   option_id:int, ingredient_id:int|null, group_id:int, step:string, name:string,
 *   quantity:int, default_quantity:int, included_quantity:int, charged_quantity:int,
 *   unit_price:int, total_price:int, calories:int, change:string
 * }
 */
final class ResolvedItem
{
    /**
     * @param  list<array<string,mixed>>  $lines     every option of the product with its resolved state
     * @param  list<array<string,mixed>>  $layers    visual stack bottom→top (one entry per option, with quantity)
     * @param  list<ResolvedItem>  $slots            resolved combo slots
     * @param  list<array{code:string,message:string,option_id?:int|null}>  $issues
     * @param  array{calories:int,protein_g:float,carbs_g:float,fat_g:float}  $nutrition
     * @param  list<string>  $allergens
     * @param  array<string,mixed>  $normalizedConfiguration
     */
    public function __construct(
        public readonly Product $product,
        public readonly int $basePrice,
        public readonly int $optionsPrice,
        public readonly array $lines,
        public readonly array $layers,
        public readonly array $slots,
        public readonly array $issues,
        public readonly array $nutrition,
        public readonly array $allergens,
        public readonly array $normalizedConfiguration,
        public readonly array $slotMeta = [],
    ) {}

    public function unitPrice(): int
    {
        return $this->basePrice + $this->optionsPrice;
    }

    public function isValid(): bool
    {
        return $this->issues === [];
    }

    /** @return list<array<string,mixed>> lines the customer actually changed or chose */
    public function selectedLines(): array
    {
        return array_values(array_filter($this->lines, fn ($l) => $l['quantity'] > 0 || in_array($l['change'], ['removed', 'replaced'], true)));
    }

    /** Fully resolved, self-contained record stored on order items (survives catalog changes). */
    public function toSnapshot(): array
    {
        return [
            'product' => [
                'id' => $this->product->id,
                'name' => $this->product->translate('name'),
                'slug' => $this->product->slug,
                'template' => $this->product->builder_template?->value,
                'layout' => $this->product->builder_template?->layout(),
                'config_version' => $this->product->config_version,
            ],
            'base_price' => $this->basePrice,
            'options_price' => $this->optionsPrice,
            'unit_price' => $this->unitPrice(),
            'options' => array_map(fn ($l) => [
                'option_id' => $l['option_id'], 'ingredient_id' => $l['ingredient_id'], 'step' => $l['step'],
                'name' => $l['name'], 'quantity' => $l['quantity'], 'default_quantity' => $l['default_quantity'],
                'unit_price' => $l['unit_price'], 'total_price' => $l['total_price'], 'change' => $l['change'],
            ], $this->selectedLines()),
            'layers' => $this->layers,
            'slots' => array_map(fn (ResolvedItem $s, array $meta) => ['slot' => $meta] + $s->toSnapshot(), $this->slots, $this->slotMeta),
            'nutrition' => $this->nutrition,
            'allergens' => $this->allergens,
        ];
    }
}
