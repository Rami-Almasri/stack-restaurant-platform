<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class SavedBuild extends Model
{
    protected $fillable = ['user_id', 'product_id', 'name', 'configuration', 'is_favorite'];

    protected function casts(): array
    {
        return ['configuration' => 'array', 'is_favorite' => 'boolean'];
    }

    protected static function booted(): void
    {
        static::creating(function (self $build) {
            $build->share_token ??= Str::lower(Str::random(12));
        });
    }

    public function product(): BelongsTo { return $this->belongsTo(Product::class); }
    public function user(): BelongsTo { return $this->belongsTo(User::class); }
}
