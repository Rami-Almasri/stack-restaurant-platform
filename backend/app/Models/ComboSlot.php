<?php

namespace App\Models;

use App\Models\Concerns\HasTranslations;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ComboSlot extends Model
{
    use HasTranslations;

    protected array $translatable = ['name'];

    protected $fillable = ['product_id', 'name', 'sort'];

    protected function casts(): array
    {
        return ['name' => 'array'];
    }

    public function choices(): HasMany
    {
        return $this->hasMany(ComboSlotProduct::class);
    }
}
