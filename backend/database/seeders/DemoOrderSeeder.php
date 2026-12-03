<?php

namespace Database\Seeders;

use App\Enums\OrderStatus;
use App\Enums\OrderType;
use App\Enums\PaymentStatus;
use App\Models\AnalyticsEvent;
use App\Models\Order;
use App\Models\OrderStatusHistory;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Restaurant;
use App\Models\Review;
use App\Models\User;
use App\Services\Builder\ConfigurationResolver;
use App\Services\Builder\ProductLoader;
use App\Services\Ordering\CheckoutCalculator;
use App\Services\Ordering\OrderService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/**
 * 30 days of plausible order history so the dashboard, reports and "most added / removed"
 * analytics have something to show. Every order is priced through the real CheckoutCalculator,
 * so totals are exactly what the live system would have charged.
 */
class DemoOrderSeeder extends Seeder
{
    private const ORDERS = 90;

    public function run(Restaurant $restaurant): void
    {
        if (Order::where('restaurant_id', $restaurant->id)->exists()) {
            return;
        }
        mt_srand(20261203);

        $resolver = app(ConfigurationResolver::class);
        $loader = app(ProductLoader::class);
        $calculator = app(CheckoutCalculator::class);
        $orders = app(OrderService::class);

        $products = Product::where('restaurant_id', $restaurant->id)->where('type', 'item')->get()->each(fn ($p) => $loader->load($p))->values();
        $weights = ['classic-chicken' => 9, 'smoky-bbq-beef' => 7, 'double-cheese-burger' => 6, 'spicy-crispy-chicken' => 6, 'truffle-mushroom' => 3,
            'veggie-burger' => 3, 'grilled-chicken-wrap' => 4, 'loaded-fries' => 6, 'classic-fries' => 5, 'milkshake' => 5, 'soft-drink' => 7];
        $customers = User::where('role', 'customer')->get();
        $names = [['Sara Ahmed', '+971502223344'], ['Karim Nasser', '+971503334455'], ['Maya Fares', '+971506667788'], ['Tom Becker', '+971507778899'], ['Aisha Rahman', '+971508889900']];
        $zone = $restaurant->deliveryZones()->first();
        $now = CarbonImmutable::now();

        for ($n = 0; $n < self::ORDERS; $n++) {
            $placed = $now->subDays(mt_rand(0, 29))->setTime(mt_rand(11, 23), mt_rand(0, 59));
            if ($placed->isFuture()) {
                $placed = $now->subMinutes(mt_rand(30, 300));
            }
            $items = [];
            foreach (range(1, mt_rand(1, 3)) as $_) {
                $product = $this->weighted($products, $weights);
                $config = $this->randomize($resolver->defaultConfiguration($product), $product);
                if (! $resolver->resolve($product, $config)->isValid()) {
                    $config = $resolver->defaultConfiguration($product);
                }
                $items[] = ['product_id' => $product->id, 'quantity' => mt_rand(1, 10) > 8 ? 2 : 1, 'configuration' => $config];
            }

            $type = [OrderType::Delivery, OrderType::Delivery, OrderType::Pickup, OrderType::DineIn][mt_rand(0, 3)];
            $user = mt_rand(1, 10) <= 4 ? $customers->random() : null;
            [$guestName, $guestPhone] = $names[array_rand($names)];
            $quote = $calculator->calculate($restaurant, $items, ['type' => $type->value, 'zone_id' => $zone->id], $user, strict: false);

            $status = $this->status($placed, $now);
            $order = new Order;
            $order->forceFill([
                'restaurant_id' => $restaurant->id, 'user_id' => $user?->id, 'number' => (string) (1001 + $n),
                'tracking_token' => (string) Str::uuid(), 'idempotency_key' => 'seed-'.$n, 'status' => $status, 'type' => $type,
                'priority' => 'normal', 'payment_method' => 'cash',
                'payment_status' => $status === OrderStatus::Delivered ? PaymentStatus::Paid : PaymentStatus::Pending,
                'customer_name' => $user?->name ?? $guestName, 'customer_phone' => $user?->phone ?? $guestPhone, 'customer_email' => $user?->email,
                'delivery_address' => $type === OrderType::Delivery ? ['recipient_name' => $user?->name ?? $guestName, 'phone' => $guestPhone, 'line1' => mt_rand(1, 90).' Al Wasl Road', 'city' => 'Dubai'] : null,
                'delivery_zone_id' => $type === OrderType::Delivery ? $zone->id : null,
                'table_number' => $type === OrderType::DineIn ? (string) mt_rand(1, 12) : null,
                'currency' => $restaurant->currency, 'subtotal' => $quote->totals->subtotal, 'discount_total' => 0,
                'delivery_fee' => $quote->totals->deliveryFee, 'tax_total' => $quote->totals->tax, 'total' => $quote->totals->total,
                'pricing_breakdown' => $quote->toArray(), 'placed_at' => $placed, 'estimated_ready_at' => $placed->addMinutes(18),
                'created_at' => $placed, 'updated_at' => $placed,
            ])->save();
            foreach ($quote->lines as $line) {
                $orders->createItem($order, $line);
            }
            $this->history($order, $status, $placed);
            $payment = new Payment;
            $payment->forceFill(['order_id' => $order->id, 'provider' => 'cash', 'amount' => $order->total, 'currency' => $order->currency,
                'status' => $order->payment_status, 'paid_at' => $order->completed_at, 'created_at' => $placed, 'updated_at' => $placed])->save();

            $this->analytics($order, $items, $placed, $user);
        }

        $this->reviews($restaurant);
    }

    private function weighted($products, array $weights): Product
    {
        $pool = [];
        foreach ($products as $p) {
            $pool = array_merge($pool, array_fill(0, $weights[$p->slug] ?? 1, $p));
        }

        return $pool[array_rand($pool)];
    }

    /** Customers' typical tweaks: extra cheese, remove onion/tomato, add bacon/avocado, swap sauce. */
    private function randomize(array $config, Product $product): array
    {
        $qty = collect($config['options'])->pluck('qty', 'id')->all();
        foreach ($product->optionGroups as $group) {
            foreach ($group->options as $option) {
                $roll = mt_rand(1, 100);
                $slug = $option->ingredient?->slug;
                if (in_array($slug, ['red-onion', 'tomato', 'pickles'], true) && isset($qty[$option->id]) && $roll <= 25) {
                    unset($qty[$option->id]);                      // removed
                } elseif ($slug === 'cheddar' && isset($qty[$option->id]) && $roll <= 30) {
                    $qty[$option->id] = min($option->max_quantity, $qty[$option->id] + 1); // extra cheese
                } elseif (in_array($slug, ['bacon', 'avocado', 'jalapeno', 'caramelized-onion', 'fried-egg', 'cheddar', 'whipped-cream', 'cookie-crumble'], true) && ! isset($qty[$option->id]) && $roll <= 18) {
                    $qty[$option->id] = 1;                          // added
                }
            }
        }

        return ['options' => collect($qty)->map(fn ($q, $id) => ['id' => (int) $id, 'qty' => $q])->values()->all()];
    }

    private function status(CarbonImmutable $placed, CarbonImmutable $now): OrderStatus
    {
        if ($placed->diffInMinutes($now) < 40) {
            return [OrderStatus::Confirmed, OrderStatus::Preparing][mt_rand(0, 1)];
        }

        return mt_rand(1, 100) <= 6 ? OrderStatus::Cancelled : OrderStatus::Delivered;
    }

    private function history(Order $order, OrderStatus $final, CarbonImmutable $placed): void
    {
        $path = match ($final) {
            OrderStatus::Cancelled => [OrderStatus::Pending, OrderStatus::Cancelled],
            OrderStatus::Confirmed => [OrderStatus::Pending, OrderStatus::Confirmed],
            OrderStatus::Preparing => [OrderStatus::Pending, OrderStatus::Confirmed, OrderStatus::Preparing],
            default => $order->type === OrderType::Delivery
                ? [OrderStatus::Pending, OrderStatus::Confirmed, OrderStatus::Preparing, OrderStatus::Ready, OrderStatus::OutForDelivery, OrderStatus::Delivered]
                : [OrderStatus::Pending, OrderStatus::Confirmed, OrderStatus::Preparing, OrderStatus::Ready, OrderStatus::Delivered],
        };
        $t = $placed;
        $prev = null;
        foreach ($path as $status) {
            OrderStatusHistory::forceCreate(['order_id' => $order->id, 'from_status' => $prev, 'to_status' => $status, 'created_at' => $t]);
            if ($col = $status->timestampColumn()) {
                $order->{$col} = $t;
            }
            $prev = $status;
            $t = $t->addMinutes(match ($status) { OrderStatus::Pending => mt_rand(1, 3), OrderStatus::Confirmed => mt_rand(1, 4), OrderStatus::Preparing => mt_rand(8, 16), OrderStatus::Ready => mt_rand(2, 6), default => mt_rand(12, 25) });
        }
        $order->save();
    }

    private function analytics(Order $order, array $items, CarbonImmutable $at, ?User $user): void
    {
        $session = Str::random(24);
        $rows = [];
        foreach ($items as $i) {
            $rows[] = ['name' => 'builder_opened', 'product_id' => $i['product_id']];
            $rows[] = ['name' => 'builder_completed', 'product_id' => $i['product_id']];
            $rows[] = ['name' => 'add_to_cart', 'product_id' => $i['product_id']];
        }
        $rows[] = ['name' => 'checkout_started', 'product_id' => null];
        if ($order->status !== OrderStatus::Cancelled) {
            $rows[] = ['name' => 'order_completed', 'product_id' => null];
        }
        // Some sessions open the builder and leave (abandonment data).
        foreach (range(0, mt_rand(0, 2)) as $_) {
            AnalyticsEvent::insert(['name' => 'builder_opened', 'session_id' => Str::random(24), 'user_id' => null, 'product_id' => $items[0]['product_id'], 'properties' => null, 'created_at' => $at->subMinutes(mt_rand(5, 600))]);
        }
        AnalyticsEvent::insert(array_map(fn ($r) => $r + ['session_id' => $session, 'user_id' => $user?->id, 'properties' => null, 'created_at' => $at], $rows));
    }

    private function reviews(Restaurant $restaurant): void
    {
        $comments = [
            5 => ['Built it with double cheddar and jalapeños — exactly as pictured. Ordering again tomorrow.', 'Best burger in Jumeirah, and I love watching it stack up in the app.', 'Super juicy and arrived hot. The house sauce is addictive.'],
            4 => ['Great flavour, delivery was a few minutes late but still hot.', 'Really good. Would love a spicier sauce option.'],
        ];
        $delivered = Order::where('restaurant_id', $restaurant->id)->where('status', 'delivered')->whereNotNull('user_id')->with('items')->get();
        foreach ($delivered as $order) {
            foreach ($order->items as $item) {
                if (! $item->product_id || Review::where('user_id', $order->user_id)->where('product_id', $item->product_id)->exists() || mt_rand(1, 10) > 6) {
                    continue;
                }
                $rating = mt_rand(1, 10) > 3 ? 5 : 4;
                $review = new Review(['rating' => $rating, 'comment' => $comments[$rating][array_rand($comments[$rating])]]);
                $review->forceFill(['user_id' => $order->user_id, 'product_id' => $item->product_id, 'order_id' => $order->id, 'is_published' => true, 'created_at' => $order->completed_at])->save();
            }
        }
        foreach (Product::where('restaurant_id', $restaurant->id)->get() as $p) {
            $stats = Review::where('product_id', $p->id)->selectRaw('AVG(rating) a, COUNT(*) c')->first();
            $p->forceFill(['rating_avg' => round((float) $stats->a, 2), 'rating_count' => (int) $stats->c])->save();
        }
    }
}
