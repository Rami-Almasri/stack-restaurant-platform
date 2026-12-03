<?php

namespace App\Exceptions;

use RuntimeException;

/**
 * Business-rule failure that is safe to show to the user (restaurant closed, invalid coupon,
 * out of delivery area, invalid status transition…). Rendered as JSON with `code`.
 */
class DomainException extends RuntimeException
{
    public function __construct(string $message, public readonly string $errorCode = 'domain_error', public readonly int $status = 422, public readonly array $context = [])
    {
        parent::__construct($message);
    }
}
