<?php

namespace App\Enums;

/**
 * Composition logic used by the frontend Food Composition Engine.
 *  stack  – vertical layers (burger, sandwich)
 *  wrap   – rolled layers shown as a cross-section
 *  radial – toppings scattered on a round base (pizza)
 *  bowl   – toppings arranged in a bowl (salad)
 *  cup    – layered liquid/toppings in a glass (drinks, shakes)
 *  plate  – simple plated item, no layers (sides, desserts)
 */
enum BuilderTemplate: string
{
    case Burger = 'burger';
    case Sandwich = 'sandwich';
    case Wrap = 'wrap';
    case Pizza = 'pizza';
    case Salad = 'salad';
    case Drink = 'drink';
    case Dessert = 'dessert';
    case Side = 'side';
    case None = 'none';

    public function layout(): string
    {
        return match ($this) {
            self::Burger, self::Sandwich => 'stack',
            self::Wrap => 'wrap',
            self::Pizza => 'radial',
            self::Salad => 'bowl',
            self::Drink => 'cup',
            self::Dessert, self::Side, self::None => 'plate',
        };
    }
}
