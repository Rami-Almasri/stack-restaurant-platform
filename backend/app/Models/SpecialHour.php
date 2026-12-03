<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SpecialHour extends Model
{
    public $timestamps = false;

    protected $fillable = ['restaurant_id', 'date', 'opens_at', 'closes_at', 'is_closed', 'note'];

    protected function casts(): array
    {
        return ['date' => 'date:Y-m-d', 'is_closed' => 'boolean'];
    }
}
