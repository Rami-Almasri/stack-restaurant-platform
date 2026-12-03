<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Address extends Model
{
    protected $fillable = [
        'label', 'recipient_name', 'phone', 'line1', 'building', 'floor', 'apartment', 'city', 'notes',
        'delivery_instructions', 'latitude', 'longitude', 'is_default',
    ];

    protected function casts(): array
    {
        return ['is_default' => 'boolean', 'latitude' => 'float', 'longitude' => 'float'];
    }

    /** Immutable copy stored on the order. */
    public function toSnapshot(): array
    {
        return $this->only([
            'label', 'recipient_name', 'phone', 'line1', 'building', 'floor', 'apartment', 'city', 'notes',
            'delivery_instructions', 'latitude', 'longitude',
        ]);
    }
}
