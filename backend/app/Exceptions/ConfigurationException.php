<?php

namespace App\Exceptions;

use RuntimeException;

/** A product configuration violated builder rules. Rendered as 422 with per-issue details. */
class ConfigurationException extends RuntimeException
{
    /** @param list<array{code:string,message:string,option_id?:int|null}> $issues */
    public function __construct(public readonly array $issues, string $message = 'This item can\'t be ordered as configured.')
    {
        parent::__construct($issues[0]['message'] ?? $message);
    }
}
