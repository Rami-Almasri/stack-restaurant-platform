<?php

namespace App\Services\Payments;

final class WebhookResult
{
    public function __construct(
        public readonly bool $handled,
        public readonly string $message = 'ok',
        public readonly bool $duplicate = false,
    ) {}
}
