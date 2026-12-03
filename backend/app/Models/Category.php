<?php

namespace App\Models;

use App\Models\Concerns\HasTranslations;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Category extends Model
{
    use HasTranslations, SoftDeletes;

    protected array $translatable = ['name', 'description'];

    protected $fillable = ['restaurant_id', 'name', 'slug', 'description', 'image_path', 'icon', 'sort', 'is_active', 'seo'];

    protected function casts(): array
    {
        return ['name' => 'array', 'description' => 'array', 'seo' => 'array', 'is_active' => 'boolean'];
    }

    public function products(): HasMany
    {
        return $this->hasMany(Product::class);
    }
}
