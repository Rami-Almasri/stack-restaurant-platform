<?php

namespace App\Support;

use Illuminate\Support\Facades\Storage;

/** Builds responsive image payloads ({src, srcset}) from stored paths. */
final class Media
{
    public const WIDTHS = [320, 640, 1280];

    /** @return array{src:string, srcset:?string}|null */
    public static function image(?string $path): ?array
    {
        if (! $path) {
            return null;
        }
        // Bundled demo assets / absolute URLs are returned untouched.
        if (str_starts_with($path, '/') || str_starts_with($path, 'http')) {
            return ['src' => $path, 'srcset' => null];
        }

        $disk = Storage::disk('public');
        $base = preg_replace('/\.[a-z0-9]+$/i', '', $path);
        $srcset = [];
        foreach (self::WIDTHS as $w) {
            $variant = "$base-$w.webp";
            if ($disk->exists($variant)) {
                $srcset[] = $disk->url($variant)." {$w}w";
            }
        }

        return ['src' => $disk->url($path), 'srcset' => $srcset ? implode(', ', $srcset) : null];
    }
}
