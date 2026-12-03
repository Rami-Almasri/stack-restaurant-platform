<?php

namespace App\Http\Resources;

use App\Services\Payments\PaymentManager;
use App\Services\Restaurant\OpeningHoursService;
use App\Support\Media;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Public restaurant settings needed by the storefront (no secrets, no internal settings). */
class RestaurantResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $hours = app(OpeningHoursService::class);
        $local = $hours->localNow($this->resource);
        $week = [];
        for ($d = 0; $d < 7; $d++) {
            $day = $local->addDays($d);
            $week[] = ['date' => $day->format('Y-m-d'), 'day_of_week' => $day->dayOfWeek] + $hours->hoursFor($this->resource, $day);
        }

        return [
            'id' => $this->id,
            'name' => $this->name,
            'slug' => $this->slug,
            'tagline' => $this->translate('tagline'),
            'description' => $this->translate('description'),
            'logo' => Media::image($this->logo_path),
            'currency' => $this->currency,
            'default_locale' => $this->default_locale,
            'timezone' => $this->timezone,
            'contact' => ['phone' => $this->phone, 'email' => $this->email, 'address' => $this->address, 'city' => $this->city, 'country' => $this->country],
            'location' => ['latitude' => $this->latitude, 'longitude' => $this->longitude],
            'branding' => $this->branding ?? new \stdClass,
            'social' => $this->social ?? new \stdClass,
            'is_open' => $hours->isOpenNow($this->resource),
            'accepting_orders' => $this->accepting_orders,
            'next_opening' => $hours->nextOpening($this->resource)?->toIso8601String(),
            'opening_hours' => $this->openingHours->map(fn ($h) => $h->only(['day_of_week', 'opens_at', 'closes_at', 'is_closed'])),
            'upcoming_hours' => $week,
            'order_types' => array_values(array_filter([
                $this->delivery_enabled ? 'delivery' : null,
                $this->pickup_enabled ? 'pickup' : null,
                $this->dine_in_enabled ? 'dine_in' : null,
            ])),
            'min_order_amount' => $this->min_order_amount,
            'prep_time_minutes' => $this->prep_time_minutes,
            'delivery_time_minutes' => $this->delivery_time_minutes,
            'scheduling' => ['enabled' => $this->scheduling_enabled, 'max_days' => $this->max_schedule_days],
            'tax' => ['rate_bps' => $this->tax_rate_bps, 'inclusive' => $this->tax_inclusive, 'on_delivery' => $this->tax_on_delivery],
            'delivery_zones' => $this->deliveryZones->where('is_active', true)->values()->map(fn ($z) => $z->only(['id', 'name', 'fee', 'min_order_amount', 'free_delivery_over', 'max_distance_km', 'extra_minutes'])),
            'payment_methods' => app(PaymentManager::class)->available(),
            'realtime' => config('broadcasting.default') === 'reverb' ? [
                'key' => config('broadcasting.connections.reverb.key'),
                'host' => config('broadcasting.connections.reverb.options.host'),
                'port' => (int) config('broadcasting.connections.reverb.options.port'),
                'scheme' => config('broadcasting.connections.reverb.options.scheme'),
            ] : null,
        ];
    }
}
