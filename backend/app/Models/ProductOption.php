<?php

namespace App\Models;

use App\Models\Concerns\HasTranslations;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductOption extends Model
{
    use HasTranslations;

    protected array $translatable = ['name'];

    protected $fillable = [
        'product_id', 'group_id', 'ingredient_id', 'name', 'price', 'calories', 'is_default', 'default_quantity',
        'min_quantity', 'max_quantity', 'is_removable', 'is_reorderable', 'layer_order', 'portions_per_unit',
        'visual_override', 'is_active', 'sort',
    ];

    protected function casts(): array
    {
        return [
            'name' => 'array', 'visual_override' => 'array', 'is_default' => 'boolean', 'is_removable' => 'boolean',
            'is_reorderable' => 'boolean', 'is_active' => 'boolean', 'price' => 'integer', 'calories' => 'integer',
            'default_quantity' => 'integer', 'min_quantity' => 'integer', 'max_quantity' => 'integer',
            'layer_order' => 'integer', 'portions_per_unit' => 'integer',
        ];
    }

    public function group(): BelongsTo { return $this->belongsTo(ProductOptionGroup::class, 'group_id'); }
    public function ingredient(): BelongsTo { return $this->belongsTo(Ingredient::class)->withTrashed(); }
    public function product(): BelongsTo { return $this->belongsTo(Product::class); }

    public function effectivePrice(): int
    {
        return $this->price ?? $this->ingredient?->price ?? 0;
    }

    public function effectiveCalories(): int
    {
        return $this->calories ?? $this->ingredient?->calories ?? 0;
    }

    public function displayName(?string $locale = null): string
    {
        return $this->translate('name', $locale) ?? $this->ingredient?->translate('name', $locale) ?? '';
    }

    /** Quantity already included in the base price. */
    public function includedQuantity(): int
    {
        return $this->is_default ? $this->default_quantity : 0;
    }
}
