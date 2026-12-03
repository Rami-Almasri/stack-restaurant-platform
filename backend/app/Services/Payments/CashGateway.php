<?php

namespace App\Services\Payments;

use App\Enums\PaymentStatus;
use App\Events\PaymentCompleted;
use App\Models\Order;
use App\Models\Payment;
use Illuminate\Http\Request;

/** Cash on delivery / pickup / at the table. Settled when the order is delivered/completed. */
class CashGateway implements PaymentGateway
{
    public function key(): string { return 'cash'; }
    public function isAvailable(): bool { return true; }
    public function requiresPrepayment(): bool { return false; }

    public function createPaymentRecord(Order $order): Payment
    {
        $payment = new Payment;
        $payment->forceFill([
            'order_id' => $order->id, 'provider' => 'cash', 'amount' => $order->total,
            'currency' => $order->currency, 'status' => PaymentStatus::Pending,
        ])->save();

        return $payment;
    }

    public function startCheckout(Order $order, Payment $payment): ?string
    {
        return null;
    }

    public function handleWebhook(Request $request): WebhookResult
    {
        return new WebhookResult(false, 'cash has no webhooks');
    }

    public function markPaid(Order $order, ?string $reference = null): void
    {
        $updated = Payment::where('order_id', $order->id)->where('provider', 'cash')
            ->where('status', PaymentStatus::Pending->value)
            ->update(['status' => PaymentStatus::Paid->value, 'paid_at' => now()]);
        if ($updated) {
            $order->payment_status = PaymentStatus::Paid;
            PaymentCompleted::dispatch($order);
        }
    }
}
