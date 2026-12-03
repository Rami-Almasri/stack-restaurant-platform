<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class OrderItem extends Model
{
    protected $guarded = ['*'];

    protected function casts(): array
    {
        return [
            'configuration' => 'array', 'snapshot' => 'array', 'base_price' => 'integer', 'options_price' => 'integer',
            'unit_price' => 'integer', 'line_total' => 'integer', 'quantity' => 'integer', 'calories' => 'integer',
        ];
    }

    public function order(): BelongsTo { return $this->belongsTo(Order::class); }
    public function product(): BelongsTo { return $this->belongsTo(Product::class)->withTrashed(); }
    public function options(): HasMany { return $this->hasMany(OrderItemOption::class); }
}
