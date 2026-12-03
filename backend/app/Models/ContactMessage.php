<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ContactMessage extends Model
{
    protected $fillable = ['user_id', 'topic', 'name', 'email', 'order_number', 'message'];

    protected function casts(): array
    {
        return ['resolved_at' => 'datetime'];
    }
}
