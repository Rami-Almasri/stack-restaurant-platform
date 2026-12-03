<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AnalyticsEvent extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['name', 'session_id', 'user_id', 'product_id', 'properties'];

    protected function casts(): array
    {
        return ['properties' => 'array'];
    }
}
