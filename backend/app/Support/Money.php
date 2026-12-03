<?php

namespace App\Support;

use NumberFormatter;

/** Money is stored as integer minor units (cents/fils). Formatting is locale-aware. */
final class Money
{
    public static function format(int $minor, string $currency, ?string $locale = null): string
    {
        $locale ??= app()->getLocale();
        $amount = $minor / 100;

        if (class_exists(NumberFormatter::class)) {
            $fmt = new NumberFormatter($locale === 'ar' ? 'ar' : 'en_US', NumberFormatter::CURRENCY);

            return $fmt->formatCurrency($amount, $currency);
        }

        return $currency.' '.number_format($amount, 2);
    }

    /** Percentage expressed in basis points, half-up rounded to minor units. */
    public static function percentOf(int $minor, int $bps): int
    {
        return (int) round($minor * $bps / 10000, 0, PHP_ROUND_HALF_UP);
    }
}
