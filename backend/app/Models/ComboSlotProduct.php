<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ComboSlotProduct extends Model
{
    public $timestamps = false;

    protected $fillable = ['combo_slot_id', 'product_id', 'extra_price', 'is_default'];

    protected function casts(): array
    {
        return ['extra_price' => 'integer', 'is_default' => 'boolean'];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
