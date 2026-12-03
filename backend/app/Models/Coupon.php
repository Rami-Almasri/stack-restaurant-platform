<?php

namespace App\Models;

use App\Enums\CouponType;
use App\Models\Concerns\HasTranslations;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Coupon extends Model
{
    use HasTranslations, SoftDeletes;

    protected array $translatable = ['description'];

    protected $fillable = [
        'restaurant_id', 'code', 'description', 'type', 'value', 'max_discount', 'min_order_amount',
        'free_ingredient_id', 'buy_quantity', 'get_quantity', 'eligible_product_ids', 'eligible_category_ids',
        'first_order_only', 'usage_limit', 'per_customer_limit', 'starts_at', 'ends_at', 'is_active', 'is_public',
    ];

    protected function casts(): array
    {
        return [
            'description' => 'array', 'type' => CouponType::class, 'eligible_product_ids' => 'array',
            'eligible_category_ids' => 'array', 'first_order_only' => 'boolean', 'is_active' => 'boolean', 'is_public' => 'boolean',
            'starts_at' => 'datetime', 'ends_at' => 'datetime', 'value' => 'integer',
            'max_discount' => 'integer', 'min_order_amount' => 'integer', 'used_count' => 'integer',
        ];
    }

    public function redemptions(): HasMany
    {
        return $this->hasMany(CouponRedemption::class);
    }
}
