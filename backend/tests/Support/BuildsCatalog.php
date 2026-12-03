<?php

namespace Tests\Support;

use App\Enums\Role;
use App\Models\Category;
use App\Models\Coupon;
use App\Models\DeliveryZone;
use App\Models\Ingredient;
use App\Models\Product;
use App\Models\ProductOption;
use App\Models\ProductOptionGroup;
use App\Models\ProductOptionRule;
use App\Models\Restaurant;
use App\Models\User;

/** Builds a restaurant + a burger from the shared pricing fixture. */
trait BuildsCatalog
{
    protected Restaurant $restaurant;
    protected Product $burger;
    /** @var array<string,int> fixture key → product_option id */
    protected array $opt = [];
    /** @var array<string,Ingredient> */
    protected array $ingredients = [];
    protected DeliveryZone $zone;

    protected function fixture(): array
    {
        return json_decode(file_get_contents(base_path('../shared/fixtures/pricing-cases.json')), true);
    }

    protected function buildCatalog(array $restaurantOverrides = []): void
    {
        $this->restaurant = Restaurant::create(array_merge([
            'name' => 'Test Kitchen', 'slug' => 'test', 'currency' => 'USD', 'timezone' => 'UTC',
            'tax_rate_bps' => 0, 'min_order_amount' => 0, 'delivery_enabled' => true, 'pickup_enabled' => true, 'dine_in_enabled' => true,
        ], $restaurantOverrides))->fresh();
        foreach (range(0, 6) as $d) { // open around the clock
            $this->restaurant->openingHours()->create(['day_of_week' => $d, 'opens_at' => '00:00', 'closes_at' => '00:00', 'is_closed' => false]);
        }
        $this->zone = $this->restaurant->deliveryZones()->create(['name' => 'Zone A', 'fee' => 300, 'min_order_amount' => 0, 'is_active' => true]);

        $category = Category::create(['restaurant_id' => $this->restaurant->id, 'name' => ['en' => 'Burgers'], 'slug' => 'burgers']);
        $fx = $this->fixture()['product'];
        $this->burger = Product::create([
            'restaurant_id' => $this->restaurant->id, 'category_id' => $category->id, 'name' => ['en' => 'Test Burger'], 'slug' => 'test-burger',
            'builder_template' => 'burger', 'base_price' => $fx['base_price'], 'base_calories' => $fx['base_calories'], 'is_customizable' => true,
        ]);

        foreach ($fx['groups'] as $gi => $g) {
            $group = ProductOptionGroup::create([
                'product_id' => $this->burger->id, 'name' => ['en' => ucfirst($g['key'])], 'step' => $g['step'], 'selection' => $g['selection'],
                'min_select' => $g['min_select'], 'max_select' => $g['max_select'], 'free_selections' => $g['free_selections'], 'sort' => $gi,
            ]);
            foreach ($g['options'] as $oi => $o) {
                $ingredient = Ingredient::create([
                    'restaurant_id' => $this->restaurant->id, 'name' => ['en' => ucfirst($o['key'])], 'slug' => $o['key'], 'kind' => $g['step'] === 'base' ? 'bread' : 'extra',
                    'price' => $o['price'], 'calories' => $o['calories'], 'visual' => ['shape' => 'generic', 'color' => '#cccccc'], 'is_available' => true,
                ]);
                $this->ingredients[$o['key']] = $ingredient;
                $this->opt[$o['key']] = ProductOption::create([
                    'product_id' => $this->burger->id, 'group_id' => $group->id, 'ingredient_id' => $ingredient->id,
                    'is_default' => $o['is_default'], 'default_quantity' => $o['default_quantity'], 'min_quantity' => $o['min_quantity'],
                    'max_quantity' => $o['max_quantity'], 'is_removable' => $o['is_removable'], 'is_reorderable' => $o['is_reorderable'],
                    'layer_order' => $o['layer_order'], 'sort' => $oi,
                ])->id;
            }
        }
        foreach ($fx['rules'] as $r) {
            ProductOptionRule::create(['product_id' => $this->burger->id, 'type' => $r['type'], 'option_id' => $this->opt[$r['option']], 'target_option_id' => $this->opt[$r['target']]]);
        }
        app(\App\Services\Restaurant\RestaurantContext::class)->set($this->restaurant);
    }

    /** @param array<string,int> $byKey */
    protected function config(array $byKey, ?array $layers = null): array
    {
        $options = [];
        foreach ($byKey as $key => $qty) {
            $options[] = ['id' => $this->opt[$key], 'qty' => $qty];
        }

        return array_filter(['options' => $options, 'layers' => $layers ? array_map(fn ($k) => $this->opt[$k], $layers) : null]);
    }

    protected function defaults(): array
    {
        return ['brioche' => 1, 'beef' => 1, 'tomato' => 1, 'lettuce' => 1, 'house' => 1];
    }

    protected function user(Role $role = Role::Customer, array $attrs = []): User
    {
        $u = User::create(array_merge(['name' => ucfirst($role->value).' User', 'email' => $role->value.uniqid().'@test.local', 'password' => 'secret123', 'phone' => '+15550001'], $attrs));
        $u->forceFill(['role' => $role])->save();

        return $u;
    }

    protected function coupon(array $attrs): Coupon
    {
        $c = new Coupon(array_merge(['type' => 'fixed', 'value' => 200, 'is_active' => true, 'min_order_amount' => 0], $attrs));
        $c->restaurant_id = $this->restaurant->id;
        $c->code = strtoupper($attrs['code'] ?? 'TEST'.uniqid());
        $c->save();

        return $c;
    }

    /** Put an item in a fresh guest cart, returning the cart token. */
    protected function cartWith(array $byKey, int $qty = 1, array $headers = []): string
    {
        $res = $this->postJson('/api/v1/cart/items', ['product_id' => $this->burger->id, 'quantity' => $qty, 'configuration' => $this->config($byKey)], $headers)->assertCreated();

        return $res->json('data.token');
    }

    protected function checkoutPayload(array $extra = []): array
    {
        return array_merge([
            'type' => 'delivery', 'payment_method' => 'cash', 'customer_name' => 'Guest', 'customer_phone' => '+15550123',
            'customer_email' => 'guest@test.local', 'delivery_zone_id' => $this->zone->id,
            'address' => ['recipient_name' => 'Guest', 'phone' => '+15550123', 'line1' => '1 Test Street'],
        ], $extra);
    }
}
