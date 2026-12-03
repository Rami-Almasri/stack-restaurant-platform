<?php

namespace App\Services\Restaurant;

use App\Exceptions\DomainException;
use App\Models\Restaurant;

/**
 * Resolves the restaurant the current request operates on. Today the deployment serves one
 * restaurant (config stack.restaurant); every query is still scoped by restaurant_id so adding
 * branch selection (header / subdomain) later only changes this class.
 */
class RestaurantContext
{
    private ?Restaurant $current = null;

    public function current(): Restaurant
    {
        if ($this->current) {
            return $this->current;
        }

        $slug = config('stack.restaurant');
        $restaurant = $slug
            ? Restaurant::where('slug', $slug)->first()
            : Restaurant::orderBy('id')->first();

        if (! $restaurant) {
            throw new DomainException('Restaurant is not configured. Run the database seeder.', 'restaurant_missing', 503);
        }

        return $this->current = $restaurant;
    }

    public function set(Restaurant $restaurant): void
    {
        $this->current = $restaurant;
    }

    public function id(): int
    {
        return $this->current()->id;
    }
}
