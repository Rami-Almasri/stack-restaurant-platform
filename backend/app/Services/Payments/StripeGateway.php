<?php

namespace App\Services\Payments;

use App\Enums\PaymentStatus;
use App\Events\PaymentCompleted;
use App\Events\PaymentFailed;
use App\Models\Order;
use App\Models\Payment;
use App\Models\PaymentWebhookEvent;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Stripe Checkout via the REST API (no SDK dependency).
 *  - startCheckout creates a Checkout Session for the server-calculated total.
 *  - Order payment state changes ONLY from verified webhooks (never from the success redirect).
 *  - Webhooks are signature-verified (HMAC-SHA256, timestamp tolerance) and de-duplicated by
 *    event id, so retries never double-process.
 */
class StripeGateway implements PaymentGateway
{
    public function key(): string { return 'stripe'; }

    public function isAvailable(): bool
    {
        return filled(config('payments.stripe.secret')) && filled(config('payments.stripe.webhook_secret'));
    }

    public function requiresPrepayment(): bool { return true; }

    public function createPaymentRecord(Order $order): Payment
    {
        $payment = new Payment;
        $payment->forceFill([
            'order_id' => $order->id, 'provider' => 'stripe', 'amount' => $order->total,
            'currency' => $order->currency, 'status' => PaymentStatus::Pending,
        ])->save();

        return $payment;
    }

    public function startCheckout(Order $order, Payment $payment): ?string
    {
        if ($payment->checkout_url && $payment->status === PaymentStatus::Pending) {
            return $payment->checkout_url; // idempotent re-entry
        }

        $frontend = rtrim(config('stack.frontend_url'), '/');
        $response = Http::asForm()
            ->withToken(config('payments.stripe.secret'))
            ->withHeaders(['Idempotency-Key' => 'order-'.$order->id.'-payment-'.$payment->id])
            ->timeout(15)
            ->post(config('payments.stripe.api_base').'/checkout/sessions', [
                'mode' => 'payment',
                'client_reference_id' => (string) $order->id,
                'success_url' => $frontend.'/orders/'.$order->tracking_token.'?paid=1',
                'cancel_url' => $frontend.'/orders/'.$order->tracking_token.'?payment=cancelled',
                'customer_email' => $order->customer_email,
                'metadata' => ['order_id' => $order->id, 'payment_id' => $payment->id],
                'line_items' => [[
                    'quantity' => 1,
                    'price_data' => [
                        'currency' => strtolower($order->currency),
                        'unit_amount' => $order->total,
                        'product_data' => ['name' => config('app.name').' order #'.$order->number],
                    ],
                ]],
            ]);

        if ($response->failed()) {
            Log::warning('stripe.checkout_failed', ['order_id' => $order->id, 'status' => $response->status()]);
            $payment->forceFill(['status' => PaymentStatus::Failed])->save();
            PaymentFailed::dispatch($order);

            return null;
        }

        $payment->forceFill([
            'provider_reference' => $response->json('id'),
            'checkout_url' => $response->json('url'),
        ])->save();

        return $payment->checkout_url;
    }

    public function handleWebhook(Request $request): WebhookResult
    {
        $payload = $request->getContent();
        $this->verifySignature($payload, (string) $request->header('Stripe-Signature'));

        $event = json_decode($payload, true);
        if (! is_array($event) || empty($event['id']) || empty($event['type'])) {
            throw new HttpException(400, 'Malformed event.');
        }

        try {
            $record = PaymentWebhookEvent::create([
                'provider' => 'stripe', 'event_id' => $event['id'], 'type' => $event['type'], 'payload' => $event,
            ]);
        } catch (UniqueConstraintViolationException) {
            return new WebhookResult(true, 'duplicate', duplicate: true);
        }

        $session = $event['data']['object'] ?? [];
        match ($event['type']) {
            'checkout.session.completed', 'checkout.session.async_payment_succeeded' => ($session['payment_status'] ?? null) === 'paid'
                ? $this->settle($session['id'] ?? '', PaymentStatus::Paid)
                : null,
            'checkout.session.expired', 'checkout.session.async_payment_failed' => $this->settle($session['id'] ?? '', PaymentStatus::Failed),
            default => null,
        };

        $record->forceFill(['processed_at' => now()])->save();

        return new WebhookResult(true);
    }

    public function markPaid(Order $order, ?string $reference = null): void
    {
        if ($reference) {
            $this->settle($reference, PaymentStatus::Paid);
        }
    }

    /** Public for testing: throws 400 unless the header carries a valid, fresh v1 signature. */
    public function verifySignature(string $payload, string $header): void
    {
        $parts = [];
        foreach (explode(',', $header) as $pair) {
            [$k, $v] = array_pad(explode('=', trim($pair), 2), 2, null);
            if ($k !== null && $v !== null) {
                $parts[$k][] = $v;
            }
        }
        $timestamp = (int) ($parts['t'][0] ?? 0);
        $signatures = $parts['v1'] ?? [];
        if (! $timestamp || ! $signatures) {
            throw new HttpException(400, 'Invalid signature.');
        }
        if (abs(time() - $timestamp) > config('payments.stripe.signature_tolerance')) {
            throw new HttpException(400, 'Signature expired.');
        }
        $expected = hash_hmac('sha256', $timestamp.'.'.$payload, (string) config('payments.stripe.webhook_secret'));
        foreach ($signatures as $sig) {
            if (hash_equals($expected, $sig)) {
                return;
            }
        }
        throw new HttpException(400, 'Invalid signature.');
    }

    private function settle(string $reference, PaymentStatus $status): void
    {
        $order = DB::transaction(function () use ($reference, $status) {
            $payment = Payment::where('provider', 'stripe')->where('provider_reference', $reference)->lockForUpdate()->first();
            if (! $payment || $payment->status === PaymentStatus::Paid) {
                return null; // unknown session or already settled – never double-apply
            }
            $payment->forceFill(['status' => $status, 'paid_at' => $status === PaymentStatus::Paid ? now() : null])->save();
            $order = $payment->order;
            $order->payment_status = $status;
            $order->save();

            return $order;
        });

        if ($order) {
            $status === PaymentStatus::Paid ? PaymentCompleted::dispatch($order) : PaymentFailed::dispatch($order);
        }
    }
}
