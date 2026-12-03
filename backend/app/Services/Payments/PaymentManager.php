<?php

namespace App\Services\Payments;

use App\Exceptions\DomainException;
use App\Models\Order;
use Illuminate\Contracts\Container\Container;

class PaymentManager
{
    /** @var array<string, PaymentGateway> */
    private array $resolved = [];

    public function __construct(private readonly Container $container) {}

    public function gateway(string $key): PaymentGateway
    {
        if (isset($this->resolved[$key])) {
            return $this->resolved[$key];
        }
        $class = config("payments.gateways.$key");
        if (! $class) {
            throw new DomainException(__('checkout.payment_method_unavailable'), 'payment_method_unavailable');
        }
        $gateway = $this->container->make($class);
        if (! $gateway->isAvailable()) {
            throw new DomainException(__('checkout.payment_method_unavailable'), 'payment_method_unavailable');
        }

        return $this->resolved[$key] = $gateway;
    }

    /** @return list<array{key:string, requires_prepayment:bool}> */
    public function available(): array
    {
        $list = [];
        foreach (array_keys(config('payments.gateways', [])) as $key) {
            try {
                $g = $this->gateway($key);
                $list[] = ['key' => $key, 'requires_prepayment' => $g->requiresPrepayment()];
            } catch (DomainException) {
                // not configured → not offered
            }
        }

        return $list;
    }

    public function requiresPrepayment(Order $order): bool
    {
        try {
            return $this->gateway($order->payment_method)->requiresPrepayment();
        } catch (DomainException) {
            return false;
        }
    }
}
