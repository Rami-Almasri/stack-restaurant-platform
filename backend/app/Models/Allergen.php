<?php

namespace App\Models;

use App\Models\Concerns\HasTranslations;
use Illuminate\Database\Eloquent\Model;

class Allergen extends Model
{
    use HasTranslations;

    public $timestamps = false;

    protected array $translatable = ['name'];

    protected $fillable = ['code', 'name', 'icon'];

    protected function casts(): array
    {
        return ['name' => 'array'];
    }
}
