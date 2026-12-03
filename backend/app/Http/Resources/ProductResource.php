<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;

/** Product detail page: card data + description, ingredients, nutrition, SEO, related. */
class ProductResource extends ProductCardResource
{
    public function toArray(Request $request): array
    {
        $base = parent::toArray($request);
        $default = app(\App\Services\Builder\ConfigurationResolver::class)->resolve($this->resource, null);

        return $base + [
            'description' => $this->translate('description'),
            'nutrition' => $default->nutrition,
            'ingredients' => array_values(array_map(fn ($l) => ['name' => $l['name'], 'quantity' => $l['quantity'], 'step' => $l['step']], array_filter($default->lines, fn ($l) => $l['quantity'] > 0))),
            'layers' => $default->layers,
            'seo' => [
                'title' => $this->seo['title'] ?? null,
                'description' => $this->seo['description'] ?? null,
            ],
            'recommendations' => ProductCardResource::collection($this->whenLoaded('recommendations')),
        ];
    }
}
