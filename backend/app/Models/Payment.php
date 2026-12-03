<?php

namespace App\Models;

use App\Enums\PaymentStatus;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Payment extends Model
{
    protected $guarded = ['*'];

    protected function casts(): array
    {
        return ['status' => PaymentStatus::class, 'meta' => 'array', 'paid_at' => 'datetime', 'amount' => 'integer'];
    }

    public function order(): BelongsTo { return $this->belongsTo(Order::class); }
}
