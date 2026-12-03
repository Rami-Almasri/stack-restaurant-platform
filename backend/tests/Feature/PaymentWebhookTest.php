<?php

namespace Tests\Feature;

use App\Enums\PaymentStatus;
use App\Models\Order;
use App\Models\Payment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\Support\BuildsCatalog;
use Tests\TestCase;

class PaymentWebhookTest extends TestCase
{
    use BuildsCatalog, RefreshDatabase;

    private const SECRET = 'whsec_test_123';

    protected function setUp(): void
    {
        parent::setUp();
        config(['payments.stripe.secret' => 'sk_test_x', 'payments.stripe.webhook_secret' => self::SECRET]);
        $this->buildCatalog();
        Http::fake(['api.stripe.com/*' => Http::response(['id' => 'cs_test_1', 'url' => 'https://checkout.stripe.test/cs_test_1'])]);
    }

    private function stripeOrder(): Order
    {
        $token = $this->cartWith($this->defaults());
        $res = $this->postJson('/api/v1/orders', $this->checkoutPayload(['payment_method' => 'stripe']), ['X-Cart-Token' => $token, 'Idempotency-Key' => 'pay-key-1'])
            ->assertCreated()->assertJsonPath('data.checkout_url', 'https://checkout.stripe.test/cs_test_1');

        return Order::findOrFail($res->json('data.id'));
    }

    private function send(array $event, ?string $secret = null)
    {
        $payload = json_encode($event);
        $t = time();
        $sig = hash_hmac('sha256', "$t.$payload", $secret ?? self::SECRET);

        return $this->call('POST', '/api/v1/webhooks/payments/stripe', [], [], [], ['HTTP_STRIPE_SIGNATURE' => "t=$t,v1=$sig", 'CONTENT_TYPE' => 'application/json'], $payload);
    }

    private function completed(string $id = 'evt_1'): array
    {
        return ['id' => $id, 'type' => 'checkout.session.completed', 'data' => ['object' => ['id' => 'cs_test_1', 'payment_status' => 'paid']]];
    }

    public function test_order_is_not_paid_until_a_verified_webhook_arrives(): void
    {
        $order = $this->stripeOrder();
        $this->assertSame(PaymentStatus::Pending, $order->payment_status);

        $this->send($this->completed())->assertOk();
        $this->assertSame(PaymentStatus::Paid, $order->fresh()->payment_status);
    }

    public function test_invalid_signature_is_rejected(): void
    {
        $order = $this->stripeOrder();
        $this->send($this->completed(), 'wrong_secret')->assertStatus(400);
        $this->assertSame(PaymentStatus::Pending, $order->fresh()->payment_status);
    }

    public function test_duplicate_webhook_is_processed_once(): void
    {
        $this->stripeOrder();
        $this->send($this->completed('evt_dup'))->assertOk()->assertJsonPath('duplicate', false);
        $this->send($this->completed('evt_dup'))->assertOk()->assertJsonPath('duplicate', true);
        $this->assertSame(1, Payment::where('status', 'paid')->count());
        $this->assertDatabaseCount('payment_webhook_events', 1);
    }

    public function test_kitchen_cannot_confirm_unpaid_online_order(): void
    {
        $order = $this->stripeOrder();
        $kitchen = $this->user(\App\Enums\Role::Kitchen);
        $this->patchJson("/api/v1/kitchen/orders/{$order->id}/status", ['status' => 'confirmed'], ['Authorization' => 'Bearer '.$kitchen->createToken('t')->plainTextToken])
            ->assertStatus(409)->assertJsonPath('code', 'payment_pending');
    }
}
