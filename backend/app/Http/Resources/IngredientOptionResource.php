<?php

namespace App\Http\Resources;

use App\Support\Media;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** A product option as the builder needs it (merged with its ingredient). Resource = ProductOption. */
class IngredientOptionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $ing = $this->ingredient;
        $available = $this->is_active && (! $ing || (! $ing->trashed() && $ing->isInStock($this->portions_per_unit)));

        return [
            'id' => $this->id,
            'ingredient_id' => $this->ingredient_id,
            'name' => $this->displayName(),
            'description' => $ing?->translate('description'),
            'kind' => $ing?->kind,
            'price' => $this->effectivePrice(),
            'calories' => $this->effectiveCalories(),
            'protein_g' => $ing?->protein_g ?? 0,
            'carbs_g' => $ing?->carbs_g ?? 0,
            'fat_g' => $ing?->fat_g ?? 0,
            'is_default' => $this->is_default,
            'default_quantity' => $this->is_default ? $this->default_quantity : 0,
            'min_quantity' => $this->min_quantity,
            'max_quantity' => $this->max_quantity,
            'is_removable' => $this->is_removable,
            'is_reorderable' => $this->is_reorderable,
            'layer_order' => $this->layer_order,
            'portions_per_unit' => $this->portions_per_unit,
            'available' => $available,
            'low_stock' => (bool) $ing?->isLowStock() && $available,
            'allergens' => $ing ? $ing->allergens->pluck('code')->values() : [],
            'dietary' => $ing?->dietary ?? [],
            'visual' => $ing && $ing->visual ? array_merge($ing->visual, $this->visual_override ?? []) : null,
            'animation' => $ing?->animation,
            'image' => Media::image($ing?->image_path),
        ];
    }
}
