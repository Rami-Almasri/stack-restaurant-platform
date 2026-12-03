<?php

namespace App\Services\Builder;

use App\Models\Product;
use Illuminate\Database\Eloquent\Collection;

/** Eager-loads everything the resolver needs in a fixed number of queries (no N+1). */
class ProductLoader
{
    public const BUILDER_RELATIONS = [
        'optionGroups.options.ingredient.allergens',
        'rules',
        'presets',
        'comboSlots.choices.product.optionGroups.options.ingredient.allergens',
        'comboSlots.choices.product.rules',
    ];

    public function load(Product $product): Product
    {
        return $product->loadMissing(self::BUILDER_RELATIONS);
    }

    /**
     * @param  list<int>  $ids
     * @return Collection<int, Product>
     */
    public function loadMany(array $ids, int $restaurantId): Collection
    {
        return Product::query()
            ->where('restaurant_id', $restaurantId)
            ->whereIn('id', array_unique($ids))
            ->with(self::BUILDER_RELATIONS)
            ->get()
            ->keyBy('id');
    }
}
