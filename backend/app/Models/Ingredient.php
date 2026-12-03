<?php

namespace App\Models;

use App\Models\Concerns\HasTranslations;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Ingredient extends Model
{
    use HasTranslations, SoftDeletes;

    protected array $translatable = ['name', 'description'];

    protected $fillable = [
        'restaurant_id', 'name', 'slug', 'description', 'kind', 'price', 'calories', 'protein_g', 'carbs_g',
        'fat_g', 'image_path', 'visual', 'animation', 'dietary', 'is_available', 'track_stock',
        'low_stock_threshold',
        // stock_quantity is intentionally NOT fillable: it only changes through InventoryService.
    ];

    protected function casts(): array
    {
        return [
            'name' => 'array', 'description' => 'array', 'visual' => 'array', 'animation' => 'array',
            'dietary' => 'array', 'is_available' => 'boolean', 'track_stock' => 'boolean',
            'price' => 'integer', 'calories' => 'integer', 'stock_quantity' => 'integer',
            'protein_g' => 'float', 'carbs_g' => 'float', 'fat_g' => 'float',
        ];
    }

    public function allergens(): BelongsToMany
    {
        return $this->belongsToMany(Allergen::class);
    }

    public function movements(): HasMany
    {
        return $this->hasMany(InventoryMovement::class)->latest('id');
    }

    /** Available to order right now: enabled and (if tracked) has at least one portion. */
    public function isInStock(int $portions = 1): bool
    {
        if (! $this->is_available) {
            return false;
        }

        return ! $this->track_stock || $this->stock_quantity >= $portions;
    }

    public function isLowStock(): bool
    {
        return $this->track_stock && $this->stock_quantity <= $this->low_stock_threshold;
    }
}
