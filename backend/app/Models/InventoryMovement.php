<?php

namespace App\Models;

use App\Enums\InventoryReason;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class InventoryMovement extends Model
{
    public const UPDATED_AT = null;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return ['reason' => InventoryReason::class];
    }

    public function user(): BelongsTo { return $this->belongsTo(User::class); }
    public function ingredient(): BelongsTo { return $this->belongsTo(Ingredient::class)->withTrashed(); }
}
