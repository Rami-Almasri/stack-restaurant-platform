<?php

namespace Tests\Feature;

use App\Models\Order;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\BuildsCatalog;
use Tests\TestCase;

class OrderPlacementTest extends TestCase
{
    use BuildsCatalog, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildCatalog();
    }

    private function place(string $cartToken, array $payload, string $key = 'test-key-0001', array $headers = [])
    {
        return $this->postJson('/api/v1/orders', $payload, $headers + ['X-Cart-Token' => $cartToken, 'Idempotency-Key' => $key]);
    }

    /** Spec §109: Burger $8 + cheese x2 $2 + bacon $2 + delivery $3 − coupon $2 = $13. */
    public function test_spec_pricing_example_totals_exactly_13_dollars(): void
    {
        $this->coupon(['code' => 'TWO', 'type' => 'fixed', 'value' => 200]);
        $token = $this->cartWith($this->defaults() + ['cheddar' => 2, 'bacon' => 1]);

        $res = $this->place($token, $this->checkoutPayload(['coupon_code' => 'TWO']))->assertCreated();

        $res->assertJsonPath('data.subtotal', 1200)
            ->assertJsonPath('data.delivery_fee', 300)
            ->assertJsonPath('data.discount_total', 200)
            ->assertJsonPath('data.tax_total', 0)
            ->assertJsonPath('data.total', 1300);
    }

    public function test_client_supplied_prices_are_ignored(): void
    {
        $token = $this->cartWith($this->defaults() + ['bacon' => 1]);
        $res = $this->place($token, $this->checkoutPayload(['total' => 1, 'subtotal' => 0, 'discount_total' => 5000, 'price' => 0]))->assertCreated();

        $res->assertJsonPath('data.total', 800 + 200 + 300);
        $this->assertSame(1300, Order::first()->total);
    }

    public function test_cart_item_price_fields_are_ignored(): void
    {
        $res = $this->postJson('/api/v1/cart/items', [
            'product_id' => $this->burger->id, 'quantity' => 1, 'unit_price' => 1, 'price' => 0,
            'configuration' => $this->config($this->defaults()),
        ])->assertCreated();
        $res->assertJsonPath('data.items.0.unit_price', 800);
    }

    public function test_tax_exclusive_is_added_and_inclusive_is_extracted(): void
    {
        $this->restaurant->update(['tax_rate_bps' => 1000, 'tax_on_delivery' => false]);
        $token = $this->cartWith($this->defaults());
        $this->place($token, $this->checkoutPayload(['type' => 'pickup']))->assertJsonPath('data.tax_total', 80)->assertJsonPath('data.total', 880);

        $this->restaurant->update(['tax_inclusive' => true]);
        $token = $this->cartWith($this->defaults());
        $this->place($token, $this->checkoutPayload(['type' => 'pickup']), 'test-key-0002')->assertJsonPath('data.tax_total', 73)->assertJsonPath('data.total', 800);
    }

    public function test_double_submit_creates_a_single_order(): void
    {
        $token = $this->cartWith($this->defaults());
        $first = $this->place($token, $this->checkoutPayload())->assertCreated();
        $second = $this->place($token, $this->checkoutPayload())->assertOk();

        $this->assertSame($first->json('data.number'), $second->json('data.number'));
        $this->assertSame(1, Order::count());
    }

    public function test_idempotency_key_is_required(): void
    {
        $token = $this->cartWith($this->defaults());
        $this->postJson('/api/v1/orders', $this->checkoutPayload(), ['X-Cart-Token' => $token])->assertStatus(400);
    }

    public function test_inventory_is_reduced_and_overselling_is_prevented(): void
    {
        $bacon = $this->ingredients['bacon'];
        $bacon->forceFill(['track_stock' => true, 'stock_quantity' => 2])->save();

        $token = $this->cartWith($this->defaults() + ['bacon' => 2]);
        $this->place($token, $this->checkoutPayload())->assertCreated();
        $this->assertSame(0, $bacon->fresh()->stock_quantity);
        $this->assertDatabaseHas('inventory_movements', ['ingredient_id' => $bacon->id, 'change' => -2, 'reason' => 'order']);

        // Bacon is now sold out: adding it is rejected with a clear message.
        $this->postJson('/api/v1/cart/items', ['product_id' => $this->burger->id, 'quantity' => 1, 'configuration' => $this->config($this->defaults() + ['bacon' => 1])])
            ->assertStatus(422)->assertJsonPath('issues.0.code', 'ingredient_unavailable');
    }

    public function test_stock_that_sells_out_between_cart_and_checkout_blocks_the_order(): void
    {
        $bacon = $this->ingredients['bacon'];
        $bacon->forceFill(['track_stock' => true, 'stock_quantity' => 1])->save();
        $token = $this->cartWith($this->defaults() + ['bacon' => 1]);
        $bacon->forceFill(['stock_quantity' => 0])->save(); // someone else bought the last one

        $this->place($token, $this->checkoutPayload())->assertStatus(422);
        $this->assertSame(0, Order::count());
    }

    public function test_cancelling_returns_stock_and_coupon_usage(): void
    {
        $customer = $this->user();
        $this->ingredients['bacon']->forceFill(['track_stock' => true, 'stock_quantity' => 5])->save();
        $coupon = $this->coupon(['code' => 'ONCE', 'usage_limit' => 1]);
        $token = $this->cartWith($this->defaults() + ['bacon' => 1], headers: $this->auth($customer));
        $order = $this->place($token, $this->checkoutPayload(['coupon_code' => 'ONCE']), 'test-key-cancel', $this->auth($customer))->assertCreated();
        $this->assertSame(1, $coupon->fresh()->used_count);
        $this->assertSame(4, $this->ingredients['bacon']->fresh()->stock_quantity);

        $this->postJson('/api/v1/me/orders/'.$order->json('data.id').'/cancel', [], $this->auth($customer))->assertOk()->assertJsonPath('data.status', 'cancelled');

        $this->assertSame(5, $this->ingredients['bacon']->fresh()->stock_quantity);
        $this->assertSame(0, $coupon->fresh()->used_count);
    }

    public function test_order_snapshot_survives_later_price_changes(): void
    {
        $token = $this->cartWith($this->defaults() + ['cheddar' => 1]);
        $res = $this->place($token, $this->checkoutPayload())->assertCreated();
        $this->ingredients['cheddar']->update(['price' => 999, 'name' => ['en' => 'Renamed']]);
        $this->burger->update(['base_price' => 5000]);

        $this->getJson('/api/v1/orders/track/'.$res->json('data.tracking_token'))
            ->assertJsonPath('data.items.0.unit_price', 900)
            ->assertJsonPath('data.items.0.changes.0.name', 'Cheddar')
            ->assertJsonPath('data.items.0.changes.0.unit_price', 100);
    }

    public function test_expired_coupon_is_rejected(): void
    {
        $this->coupon(['code' => 'OLD', 'ends_at' => now()->subDay()]);
        $token = $this->cartWith($this->defaults());
        $this->place($token, $this->checkoutPayload(['coupon_code' => 'OLD']))->assertStatus(422)->assertJsonPath('code', 'coupon_expired');
    }

    public function test_coupon_minimum_order_and_usage_limit(): void
    {
        $this->coupon(['code' => 'BIG', 'min_order_amount' => 5000]);
        $token = $this->cartWith($this->defaults());
        $this->postJson('/api/v1/cart/coupon', ['code' => 'BIG'], ['X-Cart-Token' => $token])->assertStatus(422)->assertJsonPath('code', 'coupon_min_order');

        $this->coupon(['code' => 'USED', 'usage_limit' => 1])->forceFill(['used_count' => 1])->save();
        $this->postJson('/api/v1/cart/coupon', ['code' => 'USED'], ['X-Cart-Token' => $token])->assertStatus(422)->assertJsonPath('code', 'coupon_usage_limit');
    }

    public function test_percent_coupon_respects_max_discount_and_first_order_rule(): void
    {
        $this->coupon(['code' => 'HALF', 'type' => 'percent', 'value' => 5000, 'max_discount' => 300, 'first_order_only' => true]);
        $token = $this->cartWith($this->defaults());
        $this->place($token, $this->checkoutPayload(['type' => 'pickup', 'coupon_code' => 'HALF']))->assertJsonPath('data.discount_total', 300);

        $token = $this->cartWith($this->defaults());
        $this->place($token, $this->checkoutPayload(['type' => 'pickup', 'coupon_code' => 'HALF']), 'test-key-second')
            ->assertStatus(422)->assertJsonPath('code', 'coupon_first_order_only');
    }

    public function test_free_delivery_coupon_zeroes_the_fee(): void
    {
        $this->coupon(['code' => 'SHIP', 'type' => 'free_delivery', 'value' => 0]);
        $token = $this->cartWith($this->defaults());
        $this->place($token, $this->checkoutPayload(['coupon_code' => 'SHIP']))->assertJsonPath('data.delivery_fee', 0)->assertJsonPath('data.total', 800);
    }

    public function test_closed_restaurant_rejects_asap_orders(): void
    {
        $this->restaurant->openingHours()->update(['is_closed' => true]);
        $token = $this->cartWith($this->defaults());
        $this->place($token, $this->checkoutPayload())->assertStatus(409)->assertJsonPath('code', 'restaurant_closed');
    }

    public function test_reorder_reports_ingredients_that_are_no_longer_available(): void
    {
        $customer = $this->user();
        $token = $this->cartWith($this->defaults() + ['bacon' => 1], headers: $this->auth($customer));
        $order = $this->place($token, $this->checkoutPayload(), 'test-key-reorder', $this->auth($customer))->assertCreated();
        $this->ingredients['bacon']->update(['is_available' => false]);

        $this->postJson('/api/v1/me/orders/'.$order->json('data.id').'/reorder', [], $this->auth($customer))
            ->assertOk()->assertJsonPath('data.added', 0)->assertJsonPath('data.problems.0.issues.0.code', 'ingredient_unavailable');
    }

    private function auth($user): array
    {
        return ['Authorization' => 'Bearer '.$user->createToken('t')->plainTextToken];
    }
}
