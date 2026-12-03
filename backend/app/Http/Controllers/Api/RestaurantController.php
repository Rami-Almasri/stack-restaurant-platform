<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\RestaurantResource;
use App\Models\Allergen;
use App\Models\DiningTable;
use App\Services\Builder\CatalogCache;
use Illuminate\Http\JsonResponse;

class RestaurantController extends Controller
{
    public function show(): JsonResponse
    {
        $restaurant = $this->restaurant()->load(['openingHours', 'specialHours', 'deliveryZones']);

        // Not cached as a whole: "open now" must always be live.
        return $this->ok(new RestaurantResource($restaurant));
    }

    public function allergens(): JsonResponse
    {
        return $this->ok(CatalogCache::remember('allergens', fn () => Allergen::orderBy('id')->get()
            ->map(fn ($a) => ['code' => $a->code, 'name' => $a->translate('name'), 'icon' => $a->icon])->all()));
    }

    /** QR table lookup: /t/{token} on the storefront resolves the table for dine-in. */
    public function table(string $token): JsonResponse
    {
        $table = DiningTable::where('restaurant_id', $this->restaurant()->id)
            ->where('qr_token', $token)->where('is_active', true)->firstOrFail();

        return $this->ok(['token' => $table->qr_token, 'number' => $table->number, 'label' => $table->label,
            'dine_in_enabled' => $this->restaurant()->dine_in_enabled]);
    }
}
