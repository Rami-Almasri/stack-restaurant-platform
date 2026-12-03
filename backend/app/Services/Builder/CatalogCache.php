<?php

namespace App\Services\Builder;

use Illuminate\Support\Facades\Cache;

/**
 * Version-stamped cache for public catalog payloads (menu, builder configs, settings).
 * Any admin change calls bump(); every cached key embeds the version, so stale entries are
 * simply never read again and expire on their TTL. Works with every cache store (no tags needed).
 */
class CatalogCache
{
    private const VERSION_KEY = 'catalog:version';
    private const TTL_SECONDS = 3600;

    public static function version(): int
    {
        return (int) Cache::rememberForever(self::VERSION_KEY, fn () => 1);
    }

    public static function bump(): void
    {
        Cache::forever(self::VERSION_KEY, self::version() + 1);
    }

    public static function remember(string $key, \Closure $callback): mixed
    {
        $full = sprintf('catalog:v%d:%s:%s', self::version(), app()->getLocale(), $key);

        return Cache::remember($full, self::TTL_SECONDS, $callback);
    }
}
