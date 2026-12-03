<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DiningTable extends Model
{
    protected $fillable = ['restaurant_id', 'number', 'label', 'qr_token', 'is_active'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }
}
