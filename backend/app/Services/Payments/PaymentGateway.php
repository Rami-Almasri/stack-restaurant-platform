<?php

namespace App\Services\Payments;

use App\Models\Order;
use App\Models\Payment;
use Illuminate\Http\Request;

/**
 * Provider-agnostic payment contract. Adding PayPal or a local provider means implementing this
 * interface and registering it in config/payments.php — no order code changes.
 */
interface PaymentGateway
{
    public function key(): string;

    /** Whether the gateway is configured (credentials present) and can be offered. */
    public function isAvailable(): bool;

    /** True if the order must be paid before the kitchen may confirm it. */
    public function requiresPrepayment(): bool;

    /** Called inside the order transaction: create the local payment record. */
    public function createPaymentRecord(Order $order): Payment;

    /** Called after commit: talk to the provider; returns a redirect URL if the customer must pay now. */
    public function startCheckout(Order $order, Payment $payment): ?string;

    /** Verify + process a provider webhook. Must be idempotent. */
    public function handleWebhook(Request $request): WebhookResult;

    public function markPaid(Order $order, ?string $reference = null): void;
}
