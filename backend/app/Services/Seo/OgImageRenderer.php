<?php

namespace App\Services\Seo;

/**
 * Draws a 1200×630 social preview of a creation: the actual layer stack (colours/heights from
 * the ingredient visual config), the creation name and the brand. Pure GD, no external service.
 */
class OgImageRenderer
{
    private const W = 1200;
    private const H = 630;

    public function render(array $layers, string $title, string $brand, string $accent): string
    {
        $img = imagecreatetruecolor(self::W, self::H);
        imageantialias($img, true);
        $bg = $this->color($img, '#FFF8F0');
        imagefilledrectangle($img, 0, 0, self::W, self::H, $bg);
        $accentColor = $this->color($img, $accent);
        imagefilledrectangle($img, 0, self::H - 14, self::W, self::H, $accentColor);

        // Stack, drawn bottom-up, centred in the left half.
        $cx = 380;
        $y = 520;
        $width = 420;
        $shadow = $this->color($img, '#000000', 110);
        imagefilledellipse($img, $cx, $y + 18, $width + 40, 40, $shadow);

        foreach ($layers as $layer) {
            $v = $layer['visual'] ?? [];
            $h = (int) round(($v['height'] ?? 14) * 1.6);
            $w = (int) round($width * (($v['width'] ?? 100) / 100));
            $color = $this->color($img, $v['color'] ?? '#C8A27A');
            $edge = $this->color($img, $v['accent'] ?? ($v['color'] ?? '#A0784F'));
            for ($q = 0; $q < max(1, (int) $layer['quantity']); $q++) {
                $shape = $v['shape'] ?? 'generic';
                if ($shape === 'bun_top') {
                    imagefilledarc($img, $cx, $y, $w, $h * 2.4, 180, 360, $color, IMG_ARC_PIE);
                    imagefilledellipse($img, $cx, $y, $w, 26, $edge);
                } elseif ($shape === 'sauce') {
                    imagefilledellipse($img, $cx, $y - 2, $w - 30, max(10, $h), $color);
                } else {
                    imagefilledellipse($img, $cx, $y, $w, max(18, $h + 12), $edge);
                    imagefilledrectangle($img, $cx - (int) ($w / 2) + 8, $y - (int) ($h / 2), $cx + (int) ($w / 2) - 8, $y + (int) ($h / 2) - 2, $color);
                    imagefilledellipse($img, $cx, $y - (int) ($h / 2), $w - 4, 22, $color);
                }
                $y -= max(8, $h - (int) ($v['overlap'] ?? 4));
            }
        }

        $ink = $this->color($img, '#1B1410');
        $muted = $this->color($img, '#6B5B4E');
        $font = $this->font();
        if ($font) {
            imagettftext($img, 26, 0, 660, 200, $accentColor, $font, 'Look what I built');
            $this->wrapText($img, 52, 660, 270, 480, $ink, $font, $title);
            imagettftext($img, 24, 0, 660, 540, $muted, $font, $brand.' — Build it your way');
        } else {
            imagestring($img, 5, 660, 200, 'Look what I built', $accentColor);
            imagestring($img, 5, 660, 240, mb_substr($title, 0, 40), $ink);
            imagestring($img, 4, 660, 540, $brand, $muted);
        }

        ob_start();
        imagepng($img, null, 7);

        return (string) ob_get_clean();
    }

    private function wrapText(\GdImage $img, int $size, int $x, int $y, int $maxWidth, int $color, string $font, string $text): void
    {
        $line = '';
        foreach (preg_split('/\s+/u', $text) as $word) {
            $try = trim("$line $word");
            $box = imagettfbbox($size, 0, $font, $try);
            if ($box[2] - $box[0] > $maxWidth && $line !== '') {
                imagettftext($img, $size, 0, $x, $y, $color, $font, $line);
                $y += (int) ($size * 1.3);
                $line = $word;
            } else {
                $line = $try;
            }
        }
        imagettftext($img, $size, 0, $x, $y, $color, $font, $line);
    }

    private function font(): ?string
    {
        foreach ([resource_path('fonts/og.ttf'), 'C:/Windows/Fonts/segoeuib.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'] as $f) {
            if (is_file($f)) {
                return $f;
            }
        }

        return null;
    }

    private function color(\GdImage $img, string $hex, int $alpha = 0): int
    {
        $hex = ltrim($hex, '#');

        return imagecolorallocatealpha($img, hexdec(substr($hex, 0, 2)), hexdec(substr($hex, 2, 2)), hexdec(substr($hex, 4, 2)), min(127, $alpha));
    }
}
