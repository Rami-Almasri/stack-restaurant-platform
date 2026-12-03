<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Cart extends Model
{
    protected $fillable = ['token', 'restaurant_id', 'user_id', 'coupon_code', 'converted_at'];

    protected function casts(): array
    {
        return ['converted_at' => 'datetime'];
    }

    public function items(): HasMany { return $this->hasMany(CartItem::class)->orderBy('id'); }
    public function restaurant(): BelongsTo { return $this->belongsTo(Restaurant::class); }
}
