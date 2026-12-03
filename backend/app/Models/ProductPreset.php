<?php

namespace App\Models;

use App\Models\Concerns\HasTranslations;
use Illuminate\Database\Eloquent\Model;

class ProductPreset extends Model
{
    use HasTranslations;

    protected array $translatable = ['name', 'description'];

    protected $fillable = ['product_id', 'name', 'description', 'configuration', 'is_chef_pick', 'sort'];

    protected function casts(): array
    {
        return ['name' => 'array', 'description' => 'array', 'configuration' => 'array', 'is_chef_pick' => 'boolean'];
    }
}
