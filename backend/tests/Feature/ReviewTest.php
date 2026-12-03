<?php

namespace Tests\Feature;

use App\Enums\Role;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\BuildsCatalog;
use Tests\TestCase;

class ReviewTest extends TestCase
{
    use BuildsCatalog, RefreshDatabase;

    public function test_only_verified_buyers_can_review_once(): void
    {
        $this->buildCatalog();
        $customer = $this->user();
        $auth = ['Authorization' => 'Bearer '.$customer->createToken('t')->plainTextToken];
        $url = '/api/v1/me/reviews/'.$this->burger->id;

        $this->postJson($url, ['rating' => 5], $auth)->assertForbidden();

        $token = $this->cartWith($this->defaults(), headers: $auth);
        $id = $this->postJson('/api/v1/orders', $this->checkoutPayload(['type' => 'pickup']), $auth + ['X-Cart-Token' => $token, 'Idempotency-Key' => 'review-key-1'])->json('data.id');
        $this->postJson($url, ['rating' => 5], $auth)->assertForbidden(); // not delivered yet

        $kitchen = ['Authorization' => 'Bearer '.$this->user(Role::Kitchen)->createToken('t')->plainTextToken];
        foreach (['confirmed', 'preparing', 'ready', 'delivered'] as $s) {
            $this->patchJson("/api/v1/kitchen/orders/$id/status", ['status' => $s], $kitchen)->assertOk();
        }

        $this->postJson($url, ['rating' => 4, 'comment' => '<script>x</script>Great'], $auth)->assertCreated()->assertJsonPath('data.comment', 'xGreat');
        $this->postJson($url, ['rating' => 5], $auth)->assertStatus(409);
        $this->assertSame(4.0, $this->burger->fresh()->rating_avg);
    }
}
