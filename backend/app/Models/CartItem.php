<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CartItem extends Model
{
    protected $fillable = ['product_id', 'quantity', 'configuration', 'notes', 'saved_for_later'];

    protected function casts(): array
    {
        return ['configuration' => 'array', 'saved_for_later' => 'boolean', 'quantity' => 'integer'];
    }

    public function cart(): BelongsTo { return $this->belongsTo(Cart::class); }
    public function product(): BelongsTo { return $this->belongsTo(Product::class); }
}
