<?php

namespace App\Models;

use App\Models\Concerns\HasTranslations;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Restaurant extends Model
{
    use HasTranslations;

    protected array $translatable = ['tagline', 'description'];

    protected $fillable = [
        'name', 'slug', 'tagline', 'description', 'logo_path', 'currency', 'default_locale', 'timezone',
        'phone', 'email', 'address', 'city', 'country', 'latitude', 'longitude',
        'tax_rate_bps', 'tax_inclusive', 'tax_on_delivery',
        'delivery_enabled', 'pickup_enabled', 'dine_in_enabled', 'min_order_amount',
        'prep_time_minutes', 'delivery_time_minutes', 'scheduling_enabled', 'max_schedule_days',
        'accepting_orders', 'branding', 'social', 'settings',
    ];

    protected function casts(): array
    {
        return [
            'tagline' => 'array', 'description' => 'array', 'branding' => 'array', 'social' => 'array',
            'settings' => 'array', 'tax_inclusive' => 'boolean', 'tax_on_delivery' => 'boolean',
            'delivery_enabled' => 'boolean', 'pickup_enabled' => 'boolean', 'dine_in_enabled' => 'boolean',
            'scheduling_enabled' => 'boolean', 'accepting_orders' => 'boolean',
            'latitude' => 'float', 'longitude' => 'float',
            'tax_rate_bps' => 'integer', 'min_order_amount' => 'integer',
        ];
    }

    public function openingHours(): HasMany { return $this->hasMany(OpeningHour::class)->orderBy('day_of_week'); }
    public function specialHours(): HasMany { return $this->hasMany(SpecialHour::class)->orderBy('date'); }
    public function deliveryZones(): HasMany { return $this->hasMany(DeliveryZone::class)->orderBy('sort'); }
    public function tables(): HasMany { return $this->hasMany(DiningTable::class); }
    public function categories(): HasMany { return $this->hasMany(Category::class); }
    public function products(): HasMany { return $this->hasMany(Product::class); }
    public function ingredients(): HasMany { return $this->hasMany(Ingredient::class); }
    public function orders(): HasMany { return $this->hasMany(Order::class); }
    public function coupons(): HasMany { return $this->hasMany(Coupon::class); }
}
