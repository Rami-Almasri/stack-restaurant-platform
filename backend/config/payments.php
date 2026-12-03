<?php

return [
    // Order matters: first entry is the default shown at checkout.
    'gateways' => [
        'cash' => App\Services\Payments\CashGateway::class,
        'stripe' => App\Services\Payments\StripeGateway::class,
    ],

    'stripe' => [
        'secret' => env('STRIPE_SECRET'),
        'webhook_secret' => env('STRIPE_WEBHOOK_SECRET'),
        'api_base' => env('STRIPE_API_BASE', 'https://api.stripe.com/v1'),
        'signature_tolerance' => 300, // seconds
    ],
];
