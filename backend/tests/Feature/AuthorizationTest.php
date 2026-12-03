<?php

namespace Tests\Feature;

use App\Enums\Role;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\BuildsCatalog;
use Tests\TestCase;

class AuthorizationTest extends TestCase
{
    use BuildsCatalog, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildCatalog();
    }

    private function as(Role $role): array
    {
        return ['Authorization' => 'Bearer '.$this->user($role)->createToken('t')->plainTextToken];
    }

    public function test_guests_are_rejected_from_account_and_admin(): void
    {
        $this->getJson('/api/v1/me/orders')->assertUnauthorized();
        $this->getJson('/api/v1/admin/dashboard')->assertUnauthorized();
    }

    public function test_customer_cannot_access_admin_or_kitchen(): void
    {
        $h = $this->as(Role::Customer);
        $this->getJson('/api/v1/admin/dashboard', $h)->assertForbidden();
        $this->getJson('/api/v1/kitchen/orders', $h)->assertForbidden();
        $this->patchJson('/api/v1/admin/ingredients/'.$this->ingredients['bacon']->id, ['price' => 1], $h)->assertForbidden();
    }

    public function test_kitchen_can_toggle_availability_but_not_change_prices(): void
    {
        $h = $this->as(Role::Kitchen);
        $id = $this->ingredients['bacon']->id;
        $this->patchJson("/api/v1/admin/ingredients/$id", ['is_available' => false], $h)->assertOk();
        $this->patchJson("/api/v1/admin/ingredients/$id", ['price' => 1], $h)->assertForbidden();
        $this->patchJson('/api/v1/admin/products/'.$this->burger->id, ['base_price' => 1], $h)->assertForbidden();
        $this->assertSame(200, $this->ingredients['bacon']->fresh()->price);
    }

    public function test_driver_cannot_modify_ingredients_or_see_kitchen(): void
    {
        $h = $this->as(Role::Driver);
        $this->patchJson('/api/v1/admin/ingredients/'.$this->ingredients['bacon']->id, ['is_available' => false], $h)->assertForbidden();
        $this->getJson('/api/v1/kitchen/orders', $h)->assertForbidden();
        $this->getJson('/api/v1/driver/orders', $h)->assertOk();
    }

    public function test_manager_can_change_prices_and_change_is_audited(): void
    {
        $h = $this->as(Role::Manager);
        $id = $this->ingredients['bacon']->id;
        $this->patchJson("/api/v1/admin/ingredients/$id", ['price' => 350], $h)->assertOk();
        $this->assertDatabaseHas('audit_logs', ['action' => 'ingredient.updated', 'auditable_id' => $id]);
        $this->assertSame([200, 350], \App\Models\AuditLog::latest('id')->first()->changes['price']);
    }

    public function test_only_admin_manages_staff(): void
    {
        $this->getJson('/api/v1/admin/staff', $this->as(Role::Manager))->assertForbidden();
        $this->getJson('/api/v1/admin/staff', $this->as(Role::Admin))->assertOk();
    }

    public function test_role_cannot_be_mass_assigned_on_register(): void
    {
        $this->postJson('/api/v1/auth/register', [
            'name' => 'Sneaky', 'email' => 'sneaky@test.local', 'password' => 'secret123A', 'password_confirmation' => 'secret123A', 'role' => 'admin',
        ])->assertCreated()->assertJsonPath('data.user.role', 'customer');
    }

    public function test_customer_cannot_view_another_customers_order(): void
    {
        $owner = $this->user();
        $token = $this->cartWith($this->defaults(), headers: ['Authorization' => 'Bearer '.$owner->createToken('t')->plainTextToken]);
        $order = $this->postJson('/api/v1/orders', $this->checkoutPayload(), ['X-Cart-Token' => $token, 'Idempotency-Key' => 'auth-key-1',
            'Authorization' => 'Bearer '.$owner->createToken('t2')->plainTextToken])->assertCreated();

        $this->getJson('/api/v1/me/orders/'.$order->json('data.id'), $this->as(Role::Customer))->assertForbidden();
    }

    public function test_kitchen_status_flow_and_invalid_transition(): void
    {
        $token = $this->cartWith($this->defaults());
        $id = $this->postJson('/api/v1/orders', $this->checkoutPayload(['type' => 'pickup']), ['X-Cart-Token' => $token, 'Idempotency-Key' => 'kds-key-1'])->json('data.id');
        $h = $this->as(Role::Kitchen);

        $this->patchJson("/api/v1/kitchen/orders/$id/status", ['status' => 'ready'], $h)->assertStatus(409);
        foreach (['confirmed', 'preparing', 'ready', 'delivered'] as $s) {
            $this->patchJson("/api/v1/kitchen/orders/$id/status", ['status' => $s], $h)->assertOk()->assertJsonPath('data.status', $s);
        }
        $this->assertDatabaseCount('order_status_histories', 5);
        $this->assertDatabaseHas('orders', ['id' => $id, 'payment_status' => 'paid']); // cash settled on completion
    }
}
