<?php

namespace App\Models;

use App\Enums\BuilderTemplate;
use App\Models\Concerns\HasTranslations;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Product extends Model
{
    use HasTranslations, SoftDeletes;

    protected array $translatable = ['name', 'description', 'short_description'];

    protected $fillable = [
        'restaurant_id', 'category_id', 'name', 'slug', 'description', 'short_description', 'type',
        'builder_template', 'base_price', 'compare_at_price', 'base_calories', 'image_path',
        'prep_time_minutes', 'is_customizable', 'is_active', 'is_featured', 'is_popular', 'is_new',
        'dietary', 'published_at', 'unpublished_at', 'available_from', 'available_until', 'available_days',
        'seo', 'sort',
    ];

    protected function casts(): array
    {
        return [
            'name' => 'array', 'description' => 'array', 'short_description' => 'array', 'dietary' => 'array',
            'available_days' => 'array', 'seo' => 'array',
            'builder_template' => BuilderTemplate::class,
            'base_price' => 'integer', 'compare_at_price' => 'integer', 'base_calories' => 'integer',
            'is_customizable' => 'boolean', 'is_active' => 'boolean', 'is_featured' => 'boolean',
            'is_popular' => 'boolean', 'is_new' => 'boolean', 'rating_avg' => 'float',
            'published_at' => 'datetime', 'unpublished_at' => 'datetime',
        ];
    }

    public function category(): BelongsTo { return $this->belongsTo(Category::class); }
    public function restaurant(): BelongsTo { return $this->belongsTo(Restaurant::class); }
    public function optionGroups(): HasMany { return $this->hasMany(ProductOptionGroup::class)->orderBy('sort'); }
    public function options(): HasMany { return $this->hasMany(ProductOption::class)->orderBy('sort'); }
    public function rules(): HasMany { return $this->hasMany(ProductOptionRule::class); }
    public function presets(): HasMany { return $this->hasMany(ProductPreset::class)->orderBy('sort'); }
    public function comboSlots(): HasMany { return $this->hasMany(ComboSlot::class)->orderBy('sort'); }
    public function reviews(): HasMany { return $this->hasMany(Review::class); }

    public function recommendations(): BelongsToMany
    {
        return $this->belongsToMany(self::class, 'product_recommendations', 'product_id', 'recommended_product_id')
            ->withPivot('sort')->orderByPivot('sort');
    }

    public function isCombo(): bool
    {
        return $this->type === 'combo';
    }

    /** Published, active and inside its publication window. */
    public function scopePublished(Builder $query): Builder
    {
        return $query->where('is_active', true)
            ->where(fn ($q) => $q->whereNull('published_at')->orWhere('published_at', '<=', now()))
            ->where(fn ($q) => $q->whereNull('unpublished_at')->orWhere('unpublished_at', '>', now()));
    }

    /** Time-of-day/day-of-week availability (e.g. breakfast 07:00–11:00) in restaurant local time. */
    public function isAvailableAt(CarbonInterface $localTime): bool
    {
        if (! $this->is_active) {
            return false;
        }
        if ($this->available_days && ! in_array($localTime->dayOfWeek, $this->available_days, true)) {
            return false;
        }
        if ($this->available_from && $this->available_until) {
            $t = $localTime->format('H:i:s');
            $from = $this->available_from;
            $until = $this->available_until;

            return $from <= $until ? ($t >= $from && $t < $until) : ($t >= $from || $t < $until);
        }

        return true;
    }
}
