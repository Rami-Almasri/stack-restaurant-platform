<?php

namespace App\Services\Restaurant;

use App\Exceptions\DomainException;
use App\Models\DeliveryZone;
use App\Models\Restaurant;

/**
 * Delivery quoting. Zones are distance rings around the restaurant (provider-agnostic — no map
 * SDK needed). If the address has coordinates the closest matching ring is used; otherwise the
 * customer-selected zone is used.
 */
class DeliveryService
{
    public function resolveZone(Restaurant $restaurant, ?int $zoneId, ?float $lat, ?float $lng): DeliveryZone
    {
        $zones = $restaurant->deliveryZones->where('is_active', true)->values();

        if ($lat !== null && $lng !== null && $restaurant->latitude !== null) {
            $distance = $this->distanceKm($restaurant->latitude, $restaurant->longitude, $lat, $lng);
            $zone = $zones->filter(fn ($z) => $z->max_distance_km !== null && $distance <= $z->max_distance_km)
                ->sortBy('max_distance_km')->first();
            if (! $zone) {
                throw new DomainException(__('checkout.out_of_zone'), 'out_of_zone');
            }

            return $zone;
        }

        $zone = $zoneId ? $zones->firstWhere('id', $zoneId) : null;
        if (! $zone) {
            throw new DomainException(__('checkout.zone_required'), 'zone_required');
        }

        return $zone;
    }

    public function fee(DeliveryZone $zone, int $subtotal): int
    {
        if ($zone->free_delivery_over !== null && $subtotal >= $zone->free_delivery_over) {
            return 0;
        }

        return $zone->fee;
    }

    public function distanceKm(float $lat1, float $lng1, float $lat2, float $lng2): float
    {
        $r = 6371.0;
        $dLat = deg2rad($lat2 - $lat1);
        $dLng = deg2rad($lng2 - $lng1);
        $a = sin($dLat / 2) ** 2 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLng / 2) ** 2;

        return $r * 2 * atan2(sqrt($a), sqrt(1 - $a));
    }
}
