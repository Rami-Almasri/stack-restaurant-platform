<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DeliveryZone extends Model
{
    protected $fillable = [
        'restaurant_id', 'name', 'fee', 'min_order_amount', 'free_delivery_over',
        'max_distance_km', 'extra_minutes', 'is_active', 'sort',
    ];

    protected function casts(): array
    {
        return [
            'fee' => 'integer', 'min_order_amount' => 'integer', 'free_delivery_over' => 'integer',
            'max_distance_km' => 'float', 'is_active' => 'boolean',
        ];
    }
}
