<?php

namespace App\Services\Seo;

use App\Models\Category;
use App\Models\Product;
use App\Models\Restaurant;
use App\Models\SavedBuild;
use App\Support\Media;
use App\Support\Money;

/**
 * Server-side SEO data per storefront path: title, description, canonical, Open Graph and
 * JSON-LD. Used both by the SPA (GET /api/v1/seo?path=…) and by the HTML shell Laravel serves to
 * crawlers in production, so metadata is identical either way.
 * Structured data never invents ratings: aggregateRating appears only with real verified reviews.
 */
class SeoService
{
    public function forPath(Restaurant $r, string $path): array
    {
        $path = '/'.trim(parse_url($path, PHP_URL_PATH) ?? '/', '/');
        $segments = array_values(array_filter(explode('/', $path)));
        $base = rtrim(config('stack.frontend_url'), '/');
        $brand = $r->name;
        $tagline = $r->translate('tagline') ?? 'Build it your way.';

        $meta = [
            'title' => "$brand — $tagline",
            'description' => $r->translate('description') ?? $tagline,
            'canonical' => $base.($path === '/' ? '/' : $path),
            'image' => rtrim(config('app.url'), '/').'/og-default.png',
            'type' => 'website',
            'robots' => 'index,follow',
            'json_ld' => [],
        ];

        $crumbs = [['name' => $brand, 'url' => $base.'/']];

        switch ($segments[0] ?? '') {
            case '':
                $meta['json_ld'][] = $this->restaurantSchema($r, $base);
                break;

            case 'menu':
                $crumbs[] = ['name' => __('Menu'), 'url' => $base.'/menu'];
                $meta['title'] = "Menu — $brand";
                if (isset($segments[1]) && $cat = Category::where('restaurant_id', $r->id)->where('slug', $segments[1])->where('is_active', true)->first()) {
                    $crumbs[] = ['name' => $cat->translate('name'), 'url' => $base.'/menu/'.$cat->slug];
                    $meta['title'] = ($cat->seo['title'] ?? $cat->translate('name'))." — $brand";
                    $meta['description'] = $cat->seo['description'] ?? $cat->translate('description') ?? $meta['description'];
                    if (isset($segments[2]) && $p = $this->product($r, $segments[2])) {
                        $crumbs[] = ['name' => $p->translate('name'), 'url' => $base.'/menu/'.$cat->slug.'/'.$p->slug];
                        $this->applyProduct($meta, $p, $r, $base.'/menu/'.$cat->slug.'/'.$p->slug);
                    } elseif (isset($segments[2])) {
                        $meta['robots'] = 'noindex';
                    }
                }
                break;

            case 'build':
                if (isset($segments[1]) && $p = $this->product($r, $segments[1])) {
                    $meta['title'] = 'Build your '.$p->translate('name')." — $brand";
                    $meta['description'] = 'Add, remove and stack every ingredient of the '.$p->translate('name').'. Watch it come together, then order.';
                    $meta['image'] = Media::image($p->image_path)['src'] ?? $meta['image'];
                }
                break;

            case 'b':
                if (isset($segments[1]) && $build = SavedBuild::where('share_token', $segments[1])->with('product')->first()) {
                    $meta['title'] = "Look what I built 🍔 — {$build->name}";
                    $meta['description'] = "A custom {$build->product->translate('name')} built at $brand. Try it yourself or add it to your order.";
                    $meta['image'] = rtrim(config('app.url'), '/').'/og/builds/'.$build->share_token.'.png';
                    $meta['robots'] = 'noindex,follow';
                }
                break;

            case 'faq':
                $meta['title'] = "FAQ — $brand";
                $meta['json_ld'][] = [
                    '@context' => 'https://schema.org', '@type' => 'FAQPage',
                    'mainEntity' => array_map(fn ($f) => ['@type' => 'Question', 'name' => $f['q'], 'acceptedAnswer' => ['@type' => 'Answer', 'text' => $f['a']]], __('content.faq')),
                ];
                break;

            case 'cart': case 'checkout': case 'account': case 'orders': case 'admin': case 'kitchen': case 'driver': case 'login': case 'register':
                $meta['robots'] = 'noindex,nofollow';
                $meta['title'] = ucfirst($segments[0])." — $brand";
                break;

            default:
                $pages = ['about' => 'Our story', 'contact' => 'Contact us', 'offers' => 'Offers', 'privacy' => 'Privacy policy',
                    'terms' => 'Terms of service', 'refunds' => 'Refund policy', 'delivery' => 'Delivery policy'];
                if (isset($pages[$segments[0]])) {
                    $meta['title'] = $pages[$segments[0]]." — $brand";
                }
        }

        if (count($crumbs) > 1) {
            $meta['json_ld'][] = [
                '@context' => 'https://schema.org', '@type' => 'BreadcrumbList',
                'itemListElement' => array_map(fn ($c, $i) => ['@type' => 'ListItem', 'position' => $i + 1, 'name' => $c['name'], 'item' => $c['url']], $crumbs, array_keys($crumbs)),
            ];
        }

        return $meta;
    }

    /** Minimal, escaped <head> markup for the server-rendered shell. */
    public function toHtml(array $m): string
    {
        $e = fn ($v) => htmlspecialchars((string) $v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $tags = [
            "<title>{$e($m['title'])}</title>",
            "<meta name=\"description\" content=\"{$e($m['description'])}\">",
            "<meta name=\"robots\" content=\"{$e($m['robots'])}\">",
            "<link rel=\"canonical\" href=\"{$e($m['canonical'])}\">",
            "<meta property=\"og:type\" content=\"{$e($m['type'])}\">",
            "<meta property=\"og:title\" content=\"{$e($m['title'])}\">",
            "<meta property=\"og:description\" content=\"{$e($m['description'])}\">",
            "<meta property=\"og:url\" content=\"{$e($m['canonical'])}\">",
            "<meta property=\"og:image\" content=\"{$e($m['image'])}\">",
            '<meta name="twitter:card" content="summary_large_image">',
            "<meta name=\"twitter:title\" content=\"{$e($m['title'])}\">",
            "<meta name=\"twitter:description\" content=\"{$e($m['description'])}\">",
            "<meta name=\"twitter:image\" content=\"{$e($m['image'])}\">",
        ];
        foreach ($m['json_ld'] as $ld) {
            // JSON_HEX_TAG prevents "</script>" breakouts from admin-entered text.
            $tags[] = '<script type="application/ld+json">'.json_encode($ld, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP).'</script>';
        }

        return implode("\n    ", $tags);
    }

    private function product(Restaurant $r, string $slug): ?Product
    {
        return Product::where('restaurant_id', $r->id)->where('slug', $slug)->published()->first();
    }

    private function applyProduct(array &$meta, Product $p, Restaurant $r, string $url): void
    {
        $meta['title'] = ($p->seo['title'] ?? $p->translate('name'))." — {$r->name}";
        $meta['description'] = $p->seo['description'] ?? $p->translate('short_description') ?? $p->translate('description') ?? $meta['description'];
        $meta['image'] = Media::image($p->image_path)['src'] ?? $meta['image'];
        $meta['type'] = 'product';

        $schema = [
            '@context' => 'https://schema.org',
            '@type' => 'MenuItem',
            'name' => $p->translate('name'),
            'description' => $meta['description'],
            'url' => $url,
            'offers' => [
                '@type' => 'Offer',
                'price' => number_format($p->base_price / 100, 2, '.', ''),
                'priceCurrency' => $r->currency,
                'availability' => $p->is_active ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
            ],
        ];
        if ($p->base_calories > 0) {
            $schema['nutrition'] = ['@type' => 'NutritionInformation', 'calories' => $p->base_calories.' calories'];
        }
        if ($p->rating_count > 0) { // real, verified reviews only
            $schema['aggregateRating'] = ['@type' => 'AggregateRating', 'ratingValue' => round($p->rating_avg, 1), 'reviewCount' => $p->rating_count];
        }
        $meta['json_ld'][] = $schema;
        $meta['price_label'] = Money::format($p->base_price, $r->currency);
    }

    private function restaurantSchema(Restaurant $r, string $base): array
    {
        $days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

        return array_filter([
            '@context' => 'https://schema.org',
            '@type' => 'Restaurant',
            'name' => $r->name,
            'description' => $r->translate('description'),
            'url' => $base.'/',
            'telephone' => $r->phone,
            'email' => $r->email,
            'servesCuisine' => ['Burgers', 'Sandwiches'],
            'priceRange' => '$$',
            'currenciesAccepted' => $r->currency,
            'hasMenu' => $base.'/menu',
            'acceptsReservations' => false,
            'address' => $r->address ? ['@type' => 'PostalAddress', 'streetAddress' => $r->address, 'addressLocality' => $r->city, 'addressCountry' => $r->country] : null,
            'geo' => $r->latitude ? ['@type' => 'GeoCoordinates', 'latitude' => $r->latitude, 'longitude' => $r->longitude] : null,
            'openingHoursSpecification' => $r->openingHours->where('is_closed', false)->map(fn ($h) => [
                '@type' => 'OpeningHoursSpecification', 'dayOfWeek' => $days[$h->day_of_week],
                'opens' => substr($h->opens_at, 0, 5), 'closes' => substr($h->closes_at, 0, 5),
            ])->values()->all(),
        ]);
    }
}
