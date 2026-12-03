<?php

namespace App\Http\Controllers;

use App\Models\Category;
use App\Models\DataRequest;
use App\Models\Product;
use App\Models\SavedBuild;
use App\Services\Builder\ConfigurationResolver;
use App\Services\Builder\ProductLoader;
use App\Services\Seo\OgImageRenderer;
use App\Services\Seo\SeoService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class WebController extends Controller
{
    public function __construct(private readonly SeoService $seo) {}

    /**
     * Serves the built SPA with per-route SEO tags injected (crawlers get complete metadata
     * without executing JS). Falls back to a small SEO-only document when the SPA isn't built.
     */
    public function spa(Request $request): Response
    {
        $r = $this->restaurant()->load('openingHours');
        $meta = $this->seo->forPath($r, $request->path());
        $head = $this->seo->toHtml($meta);
        $index = config('stack.spa_index');

        if (is_file($index)) {
            $html = file_get_contents($index);
            $html = preg_replace('#<title>.*?</title>#s', '', $html);
            $html = str_replace('<!--app-head-->', $head, $html);
            $html = str_replace('<html lang="en"', '<html lang="'.app()->getLocale().'"', $html);
        } else {
            $e = fn ($v) => htmlspecialchars((string) $v, ENT_QUOTES, 'UTF-8');
            $front = rtrim(config('stack.frontend_url'), '/').'/'.ltrim($request->path(), '/');
            $html = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n    $head\n</head><body><h1>{$e($meta['title'])}</h1><p>{$e($meta['description'])}</p><p><a href=\"{$e($front)}\">Open</a></p></body></html>";
        }

        return response($html, 200, ['Content-Type' => 'text/html; charset=UTF-8', 'Cache-Control' => 'public, max-age=60']);
    }

    public function seo(Request $request): JsonResponse
    {
        $path = (string) $request->validate(['path' => ['required', 'string', 'max:300']])['path'];

        return $this->ok($this->seo->forPath($this->restaurant()->load('openingHours'), $path));
    }

    public function faq(): JsonResponse
    {
        return $this->ok(__('content.faq'));
    }

    public function sitemap(): Response
    {
        $r = $this->restaurant();
        $xml = Cache::remember('sitemap:'.$r->id.':'.\App\Services\Builder\CatalogCache::version(), 3600, function () use ($r) {
            $base = rtrim(config('stack.frontend_url'), '/');
            $urls = [['loc' => $base.'/', 'priority' => '1.0'], ['loc' => $base.'/menu', 'priority' => '0.9']];
            foreach (['about', 'contact', 'faq', 'offers', 'privacy', 'terms', 'refunds', 'delivery'] as $p) {
                $urls[] = ['loc' => "$base/$p", 'priority' => '0.4'];
            }
            $cats = Category::where('restaurant_id', $r->id)->where('is_active', true)->get()->keyBy('id');
            foreach ($cats as $c) {
                $urls[] = ['loc' => "$base/menu/{$c->slug}", 'priority' => '0.7', 'lastmod' => $c->updated_at];
            }
            Product::where('restaurant_id', $r->id)->published()->get(['slug', 'category_id', 'updated_at', 'is_customizable'])->each(function ($p) use (&$urls, $base, $cats) {
                if ($cat = $cats->get($p->category_id)) {
                    $urls[] = ['loc' => "$base/menu/{$cat->slug}/{$p->slug}", 'priority' => '0.8', 'lastmod' => $p->updated_at];
                    if ($p->is_customizable) {
                        $urls[] = ['loc' => "$base/build/{$p->slug}", 'priority' => '0.6', 'lastmod' => $p->updated_at];
                    }
                }
            });

            $out = '<?xml version="1.0" encoding="UTF-8"?>'."\n".'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">';
            foreach ($urls as $u) {
                $out .= '<url><loc>'.htmlspecialchars($u['loc'], ENT_XML1).'</loc>'
                    .(isset($u['lastmod']) ? '<lastmod>'.$u['lastmod']->toAtomString().'</lastmod>' : '')
                    .'<priority>'.$u['priority'].'</priority></url>';
            }

            return $out.'</urlset>';
        });

        return response($xml, 200, ['Content-Type' => 'application/xml']);
    }

    public function robots(): Response
    {
        $base = rtrim(config('app.url'), '/');
        $lines = app()->isProduction()
            ? ['User-agent: *', 'Disallow: /cart', 'Disallow: /checkout', 'Disallow: /account', 'Disallow: /orders', 'Disallow: /admin', 'Disallow: /kitchen', 'Disallow: /driver', 'Disallow: /api/', "Sitemap: $base/sitemap.xml"]
            : ['User-agent: *', 'Disallow: /']; // never index staging / local

        return response(implode("\n", $lines)."\n", 200, ['Content-Type' => 'text/plain']);
    }

    /** Open Graph preview image of a shared creation (rendered with GD, cached on disk). */
    public function buildImage(string $token, OgImageRenderer $renderer, ConfigurationResolver $resolver, ProductLoader $loader): Response
    {
        $build = SavedBuild::where('share_token', $token)->with('product')->firstOrFail();
        $path = "og/builds/{$build->share_token}-{$build->updated_at->timestamp}.png";
        $disk = Storage::disk('public');

        if (! $disk->exists($path)) {
            $resolved = $resolver->resolve($loader->load($build->product), $build->configuration);
            $disk->put($path, $renderer->render($resolved->layers, $build->name, $this->restaurant()->name, $this->restaurant()->branding['primary'] ?? '#E8590C'));
        }

        return response($disk->get($path), 200, ['Content-Type' => 'image/png', 'Cache-Control' => 'public, max-age=86400']);
    }

    /** Default social preview: the featured product's real default stack. Cached per catalog version. */
    public function defaultImage(OgImageRenderer $renderer, ConfigurationResolver $resolver, ProductLoader $loader): Response
    {
        $r = $this->restaurant();
        $path = 'og/default-'.\App\Services\Builder\CatalogCache::version().'.png';
        $disk = Storage::disk('public');
        if (! $disk->exists($path)) {
            $product = Product::where('restaurant_id', $r->id)->published()->where('is_featured', true)->where('builder_template', 'burger')->where('type', 'item')->first()
                ?? Product::where('restaurant_id', $r->id)->published()->first();
            $layers = $product ? $resolver->resolve($loader->load($product), null)->layers : [];
            $disk->put($path, $renderer->render($layers, $r->translate('tagline') ?? $r->name, $r->name, $r->branding['primary'] ?? '#E8590C'));
        }

        return response($disk->get($path), 200, ['Content-Type' => 'image/png', 'Cache-Control' => 'public, max-age=86400']);
    }

    public function downloadExport(Request $request, DataRequest $dataRequest): StreamedResponse
    {
        abort_unless($request->hasValidSignature(), 403, 'This link has expired.');
        abort_unless($dataRequest->type === 'export' && $dataRequest->file_path, 404);

        return Storage::disk('local')->download($dataRequest->file_path, 'my-stack-data.json');
    }
}
