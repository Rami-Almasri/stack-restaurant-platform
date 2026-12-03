<?php

namespace App\Models;

use App\Enums\OptionSelection;
use App\Models\Concerns\HasTranslations;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ProductOptionGroup extends Model
{
    use HasTranslations;

    protected array $translatable = ['name', 'description'];

    protected $fillable = ['product_id', 'name', 'description', 'step', 'selection', 'min_select', 'max_select', 'free_selections', 'sort'];

    protected function casts(): array
    {
        return [
            'name' => 'array', 'description' => 'array', 'selection' => OptionSelection::class,
            'min_select' => 'integer', 'max_select' => 'integer', 'free_selections' => 'integer',
        ];
    }

    public function product(): BelongsTo { return $this->belongsTo(Product::class); }
    public function options(): HasMany { return $this->hasMany(ProductOption::class, 'group_id')->orderBy('sort'); }

    public function isRequired(): bool
    {
        return $this->min_select > 0;
    }
}
