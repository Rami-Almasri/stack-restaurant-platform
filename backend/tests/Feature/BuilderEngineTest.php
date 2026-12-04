<?php

namespace Tests\Feature;

use App\Services\Builder\ConfigurationResolver;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\BuildsCatalog;
use Tests\TestCase;

class BuilderEngineTest extends TestCase
{
    use BuildsCatalog, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildCatalog();
    }

    private function resolve(array $config, int $qty = 1)
    {
        return app(ConfigurationResolver::class)->resolve($this->burger->fresh(), $config, $qty);
    }

    public function test_layers_follow_admin_layer_order_and_quantity(): void
    {
        $r = $this->resolve($this->config($this->defaults() + ['cheddar' => 2]));
        $this->assertSame(['Brioche', 'Beef', 'Cheddar', 'Tomato', 'Lettuce', 'House'], array_column($r->layers, 'name'));
        $this->assertSame(2, $r->layers[2]['quantity']);
    }

    public function test_customer_can_reorder_reorderable_layers(): void
    {
        $r = $this->resolve($this->config($this->defaults(), ['brioche', 'lettuce', 'beef', 'tomato', 'house']));
        $this->assertTrue($r->isValid());
        $this->assertSame(['Brioche', 'Lettuce', 'Beef', 'Tomato', 'House'], array_column($r->layers, 'name'));
    }

    public function test_fixed_layer_cannot_be_moved(): void
    {
        $r = $this->resolve($this->config($this->defaults(), ['beef', 'brioche', 'tomato', 'lettuce', 'house']));
        $this->assertContains('layer_order_invalid', array_column($r->issues, 'code'));
    }

    public function test_newly_added_layer_is_inserted_at_its_default_position(): void
    {
        // Client sent an order without cheddar (just added) → cheddar slots in above beef.
        $r = $this->resolve($this->config($this->defaults() + ['cheddar' => 1], ['brioche', 'lettuce', 'beef', 'tomato', 'house']));
        $this->assertTrue($r->isValid());
        $this->assertSame(['Brioche', 'Lettuce', 'Beef', 'Cheddar', 'Tomato', 'House'], array_column($r->layers, 'name'));
    }

    public function test_swapping_a_single_choice_marks_the_default_replaced_not_removed(): void
    {
        $bunGroup = $this->burger->optionGroups()->where('step', 'base')->first();
        $sesame = \App\Models\ProductOption::create([
            'product_id' => $this->burger->id, 'group_id' => $bunGroup->id, 'ingredient_id' => $this->ingredients['brioche']->id,
            'name' => ['en' => 'Sesame'], 'is_default' => false, 'max_quantity' => 1, 'layer_order' => 0, 'is_reorderable' => false,
        ]);
        $this->burger->options()->where('id', $this->opt['brioche'])->update(['is_removable' => true]);

        $r = $this->resolve(['options' => [['id' => $sesame->id, 'qty' => 1], ['id' => $this->opt['beef'], 'qty' => 1]]]);
        $changes = collect($r->lines)->pluck('change', 'option_id');
        $this->assertSame('replaced', $changes[$this->opt['brioche']]);
        $this->assertSame('chosen', $changes[$sesame->id]);
        $this->assertContains('replaced', array_column($r->toSnapshot()['options'], 'change'));
    }

    public function test_unknown_option_is_rejected(): void
    {
        $r = $this->resolve(['options' => [['id' => 999999, 'qty' => 1]]]);
        $this->assertContains('option_unknown', array_column($r->issues, 'code'));
    }

    public function test_unavailable_ingredient_is_reported_with_its_name(): void
    {
        $this->ingredients['bacon']->update(['is_available' => false]);
        $r = $this->resolve($this->config($this->defaults() + ['bacon' => 1]));
        $issue = collect($r->issues)->firstWhere('code', 'ingredient_unavailable');
        $this->assertNotNull($issue);
        $this->assertStringContainsString('Bacon is no longer available', $issue['message']);
    }

    public function test_stock_is_checked_against_item_quantity(): void
    {
        $bacon = $this->ingredients['bacon'];
        $bacon->forceFill(['track_stock' => true, 'stock_quantity' => 3])->save();
        $this->assertTrue($this->resolve($this->config($this->defaults() + ['bacon' => 1]), 3)->isValid());
        $this->assertFalse($this->resolve($this->config($this->defaults() + ['bacon' => 2]), 2)->isValid());
    }

    public function test_snapshot_is_self_contained(): void
    {
        $withoutTomato = array_diff_key($this->defaults(), ['tomato' => 1]);
        $snap = $this->resolve($this->config($withoutTomato + ['cheddar' => 2]))->toSnapshot();
        $cheddar = collect($snap['options'])->firstWhere('name', 'Cheddar');
        $this->assertSame(['quantity' => 2, 'unit_price' => 100, 'total_price' => 200, 'change' => 'added'],
            array_intersect_key($cheddar, array_flip(['quantity', 'unit_price', 'total_price', 'change'])));
        $this->assertSame('removed', collect($snap['options'])->firstWhere('name', 'Tomato')['change']);
        $this->assertSame('Test Burger', $snap['product']['name']);
    }

    public function test_builder_endpoint_returns_engine_payload(): void
    {
        $this->getJson('/api/v1/products/test-burger/builder')
            ->assertOk()
            ->assertJsonPath('data.layout', 'stack')
            ->assertJsonCount(6, 'data.groups')
            ->assertJsonPath('data.default_configuration.options.0.id', $this->opt['brioche']);
    }
}
