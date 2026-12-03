<?php

namespace Tests\Unit;

use App\Enums\OrderStatus;
use App\Models\Restaurant;
use App\Services\Pricing\OrderTotals;
use PHPUnit\Framework\TestCase;

class OrderTotalsTest extends TestCase
{
    private function restaurant(int $bps, bool $inclusive = false, bool $onDelivery = false): Restaurant
    {
        $r = new Restaurant;
        $r->tax_rate_bps = $bps;
        $r->tax_inclusive = $inclusive;
        $r->tax_on_delivery = $onDelivery;

        return $r;
    }

    public function test_no_tax(): void
    {
        $t = OrderTotals::calculate($this->restaurant(0), 1200, 200, 300);
        $this->assertSame(1300, $t->total);
    }

    public function test_exclusive_tax_on_goods_and_delivery(): void
    {
        $t = OrderTotals::calculate($this->restaurant(500, false, true), 1000, 0, 200);
        $this->assertSame(60, $t->tax);
        $this->assertSame(1260, $t->total);
    }

    public function test_discount_never_exceeds_subtotal(): void
    {
        $t = OrderTotals::calculate($this->restaurant(0), 500, 9999, 0);
        $this->assertSame(500, $t->discount);
        $this->assertSame(0, $t->total);
    }

    public function test_free_delivery_discount(): void
    {
        $t = OrderTotals::calculate($this->restaurant(0), 1000, 0, 300, 300);
        $this->assertSame(0, $t->deliveryFee);
        $this->assertSame(1000, $t->total);
    }

    public function test_order_status_machine(): void
    {
        $this->assertTrue(OrderStatus::Pending->canTransitionTo(OrderStatus::Confirmed));
        $this->assertFalse(OrderStatus::Pending->canTransitionTo(OrderStatus::Delivered));
        $this->assertFalse(OrderStatus::Delivered->canTransitionTo(OrderStatus::Cancelled));
        $this->assertSame([], OrderStatus::Refunded->transitions());
    }
}
