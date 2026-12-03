<?php

namespace Database\Seeders;

use App\Enums\Role;
use App\Models\Coupon;
use App\Models\Restaurant;
use App\Models\User;
use App\Services\Builder\CatalogCache;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/**
 * Demo restaurant "STACK." — run with `php artisan migrate:fresh --seed`.
 * Staff logins (password from SEED_ADMIN_PASSWORD, default "password"):
 *   admin@stack.test · manager@stack.test · kitchen@stack.test · driver@stack.test
 * Customers: rami@example.com · lina@example.com
 */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $restaurant = Restaurant::updateOrCreate(['slug' => 'stack'], [
            'name' => 'STACK.',
            'tagline' => ['en' => 'Build it your way.', 'ar' => 'ابنِها على طريقتك.'],
            'description' => [
                'en' => 'Premium burgers and sandwiches built layer by layer — by you. Pick every ingredient, watch it stack, and we\'ll cook it exactly like that.',
                'ar' => 'برغر وسندويشات فاخرة تُبنى طبقة بطبقة — بيدك. اختر كل مكوّن وشاهده يتكدّس، وسنطهوه تمامًا كما صممته.',
            ],
            'currency' => 'USD',
            'default_locale' => 'en',
            'timezone' => 'Asia/Dubai',
            'phone' => '+971 4 555 0142',
            'email' => 'hello@stack.test',
            'address' => '14 Al Wasl Road, Jumeirah 1',
            'city' => 'Dubai',
            'country' => 'AE',
            'latitude' => 25.2141,
            'longitude' => 55.2582,
            'tax_rate_bps' => 500,          // 5 % VAT, added at checkout
            'tax_inclusive' => false,
            'tax_on_delivery' => true,
            'delivery_enabled' => true,
            'pickup_enabled' => true,
            'dine_in_enabled' => true,
            'min_order_amount' => 800,
            'prep_time_minutes' => 15,
            'delivery_time_minutes' => 20,
            'scheduling_enabled' => true,
            'max_schedule_days' => 3,
            'accepting_orders' => true,
            'branding' => ['primary' => '#E8590C', 'secondary' => '#1B1410', 'radius' => 'lg', 'font' => 'jakarta', 'button_style' => 'solid'],
            'social' => ['instagram' => 'https://instagram.com/', 'tiktok' => 'https://tiktok.com/'],
        ]);

        // Open late every day; Friday opens at noon.
        foreach (range(0, 6) as $day) {
            $restaurant->openingHours()->updateOrCreate(['day_of_week' => $day], [
                'opens_at' => $day === 5 ? '12:00' : '08:00', 'closes_at' => '03:00', 'is_closed' => false,
            ]);
        }

        $restaurant->deliveryZones()->delete();
        foreach ([
            ['Zone A · Jumeirah & Al Wasl', 200, 0, 4000, 3, 0],
            ['Zone B · Downtown & Al Quoz', 350, 1200, null, 6, 5],
            ['Zone C · Marina & Business Bay', 500, 2000, null, 10, 12],
        ] as $i => [$name, $fee, $min, $free, $km, $extra]) {
            $restaurant->deliveryZones()->create(['name' => $name, 'fee' => $fee, 'min_order_amount' => $min, 'free_delivery_over' => $free,
                'max_distance_km' => $km, 'extra_minutes' => $extra, 'is_active' => true, 'sort' => $i]);
        }

        foreach (range(1, 12) as $n) {
            $restaurant->tables()->updateOrCreate(['number' => (string) $n], ['label' => $n <= 8 ? 'Main hall' : 'Terrace', 'qr_token' => 'table-'.$n.'-'.Str::lower(Str::random(8)), 'is_active' => true]);
        }

        $password = env('SEED_ADMIN_PASSWORD', 'password');
        foreach ([
            ['Nadia Haddad', 'admin@stack.test', Role::Admin, '+971500000001'],
            ['Omar Khalil', 'manager@stack.test', Role::Manager, '+971500000002'],
            ['Kitchen Line', 'kitchen@stack.test', Role::Kitchen, '+971500000003'],
            ['Yousef Driver', 'driver@stack.test', Role::Driver, '+971500000004'],
            ['Rami Saleh', 'rami@example.com', Role::Customer, '+971501112233'],
            ['Lina Mansour', 'lina@example.com', Role::Customer, '+971504445566'],
        ] as [$name, $email, $role, $phone]) {
            $user = User::firstOrNew(['email' => $email]);
            $user->fill(['name' => $name, 'phone' => $phone, 'password' => $password, 'locale' => 'en']);
            $user->forceFill(['role' => $role, 'email_verified_at' => now()])->save();
        }

        $rami = User::where('email', 'rami@example.com')->first();
        if (! $rami->addresses()->exists()) {
            $rami->addresses()->create(['label' => 'home', 'recipient_name' => 'Rami Saleh', 'phone' => '+971501112233', 'line1' => '22 Al Hudaiba Street',
                'building' => 'Sunset Residence', 'floor' => '4', 'apartment' => '402', 'city' => 'Dubai', 'delivery_instructions' => 'Ring twice, please.',
                'latitude' => 25.2300, 'longitude' => 55.2700, 'is_default' => true]);
            $rami->addresses()->create(['label' => 'work', 'recipient_name' => 'Rami Saleh', 'phone' => '+971501112233', 'line1' => 'Boulevard Plaza, Tower 1',
                'floor' => '17', 'city' => 'Dubai', 'delivery_instructions' => 'Leave at reception.', 'latitude' => 25.1950, 'longitude' => 55.2750]);
        }

        $this->call(CatalogSeeder::class, false, ['restaurant' => $restaurant]);
        $this->coupons($restaurant);
        $this->call(DemoOrderSeeder::class, false, ['restaurant' => $restaurant]);

        CatalogCache::bump();
    }

    private function coupons(Restaurant $r): void
    {
        $avocado = $r->ingredients()->where('slug', 'avocado')->value('id');
        $shake = $r->products()->where('slug', 'milkshake')->value('id');
        foreach ([
            ['WELCOME10', 'percent', 1000, ['en' => '10% off your first order (up to $5)', 'ar' => 'خصم 10٪ على طلبك الأول (حتى 5$)'], ['first_order_only' => true, 'max_discount' => 500]],
            ['STACK5', 'fixed', 500, ['en' => '$5 off orders over $25', 'ar' => 'خصم 5$ للطلبات فوق 25$'], ['min_order_amount' => 2500, 'per_customer_limit' => 3]],
            ['FREEDEL', 'free_delivery', 0, ['en' => 'Free delivery on orders over $15', 'ar' => 'توصيل مجاني للطلبات فوق 15$'], ['min_order_amount' => 1500]],
            ['AVOFREE', 'free_ingredient', 0, ['en' => 'Free extra avocado on every item', 'ar' => 'أفوكادو إضافي مجانًا'], ['free_ingredient_id' => $avocado]],
            ['SHAKE2', 'bxgy', 0, ['en' => 'Buy one milkshake, get one free', 'ar' => 'اشترِ ميلك شيك واحصل على الثاني مجانًا'], ['buy_quantity' => 1, 'get_quantity' => 1, 'eligible_product_ids' => [$shake]]],
            ['SUMMER20', 'percent', 2000, ['en' => 'Summer special (expired)', 'ar' => 'عرض الصيف (منتهي)'], ['ends_at' => now()->subMonth()]],
        ] as [$code, $type, $value, $desc, $extra]) {
            Coupon::withTrashed()->updateOrCreate(['restaurant_id' => $r->id, 'code' => $code], array_merge([
                'type' => $type, 'value' => $value, 'description' => $desc, 'is_active' => true, 'is_public' => $code !== 'SUMMER20', 'deleted_at' => null,
                'min_order_amount' => 0, 'max_discount' => null, 'first_order_only' => false, 'starts_at' => null, 'ends_at' => null,
            ], $extra));
        }
    }
}
