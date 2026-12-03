<?php

namespace App\Http\Resources;

use App\Services\Builder\ConfigurationResolver;
use App\Support\Media;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Menu card. Expects optionGroups.options.ingredient + category loaded (ProductLoader). */
class ProductCardResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $default = app(ConfigurationResolver::class)->resolve($this->resource, null);

        return [
            'id' => $this->id,
            'slug' => $this->slug,
            'category' => $this->relationLoaded('category') && $this->category ? ['id' => $this->category->id, 'slug' => $this->category->slug, 'name' => $this->category->translate('name')] : null,
            'name' => $this->translate('name'),
            'short_description' => $this->translate('short_description') ?? $this->translate('description'),
            'type' => $this->type,
            'template' => $this->builder_template->value,
            'layout' => $this->builder_template->layout(),
            'price' => $default->unitPrice(),
            'compare_at_price' => $this->compare_at_price,
            'calories' => $default->nutrition['calories'],
            'protein_g' => $default->nutrition['protein_g'],
            'allergens' => $default->allergens,
            'image' => Media::image($this->image_path),
            'is_customizable' => $this->is_customizable,
            'is_featured' => $this->is_featured,
            'is_popular' => $this->is_popular,
            'is_new' => $this->is_new,
            'dietary' => $this->dietary ?? [],
            'rating' => $this->rating_count > 0 ? ['average' => round($this->rating_avg, 1), 'count' => $this->rating_count] : null,
            'available' => $this->is_active && $default->isValid(),
            'prep_time_minutes' => $this->prep_time_minutes,
            // Visual preview of the default build (for the card "mini stack").
            'preview_layers' => array_map(fn ($l) => ['kind' => $l['kind'], 'quantity' => $l['quantity'], 'visual' => $l['visual']], $default->layers),
        ];
    }
}
