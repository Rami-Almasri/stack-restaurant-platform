<?php

namespace App\Services\Support;

use App\Support\Media;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Stores admin uploads under a random server-generated name (user filenames are never used),
 * re-encodes them through GD (which also strips EXIF/metadata and any embedded payloads) and
 * produces WebP variants for srcset. Upload validation (mime, size, dimensions) happens in the
 * Form Request before this is called.
 */
class ImageService
{
    private const QUALITY = 82;

    public function store(UploadedFile $file, string $directory): string
    {
        $source = $this->load($file->getRealPath(), $file->getMimeType());
        $name = trim($directory, '/').'/'.Str::lower(Str::ulid());
        $disk = Storage::disk('public');

        $width = imagesx($source);
        $master = $this->resize($source, min($width, max(Media::WIDTHS)));
        $disk->put("$name.webp", $this->encode($master));

        foreach (Media::WIDTHS as $w) {
            if ($w < $width) {
                $disk->put("$name-$w.webp", $this->encode($this->resize($source, $w)));
            }
        }

        return "$name.webp";
    }

    public function delete(?string $path): void
    {
        if (! $path || str_starts_with($path, '/') || str_starts_with($path, 'http')) {
            return;
        }
        $base = preg_replace('/\.webp$/', '', $path);
        Storage::disk('public')->delete(array_merge([$path], array_map(fn ($w) => "$base-$w.webp", Media::WIDTHS)));
    }

    private function load(string $path, ?string $mime): \GdImage
    {
        $img = match ($mime) {
            'image/jpeg' => @imagecreatefromjpeg($path),
            'image/png' => @imagecreatefrompng($path),
            'image/webp' => @imagecreatefromwebp($path),
            default => false,
        };
        if (! $img) {
            throw new RuntimeException('Unsupported or corrupt image.');
        }
        imagepalettetotruecolor($img);
        imagealphablending($img, false);
        imagesavealpha($img, true);

        return $img;
    }

    private function resize(\GdImage $src, int $width): \GdImage
    {
        $w = imagesx($src);
        $h = imagesy($src);
        if ($width >= $w) {
            return $src;
        }
        $height = (int) round($h * $width / $w);
        $dst = imagecreatetruecolor($width, $height);
        imagealphablending($dst, false);
        imagesavealpha($dst, true);
        imagecopyresampled($dst, $src, 0, 0, 0, 0, $width, $height, $w, $h);

        return $dst;
    }

    private function encode(\GdImage $img): string
    {
        ob_start();
        imagewebp($img, null, self::QUALITY);

        return (string) ob_get_clean();
    }
}
