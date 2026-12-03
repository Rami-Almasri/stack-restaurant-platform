<?php

namespace App\Services\Builder;

use App\Http\Resources\CategoryResource;
use App\Http\Resources\ProductCardResource;
use App\Models\Category;
use App\Models\Ingredient;
use App\Models\Product;
use App\Models\Restaurant;

/**
 * Public menu. The full list of product cards is built once per (catalog version, locale) and
 * cached; filters and search run in memory over that list, which is fast for restaurant-sized
 * menus (hundreds of items) and keeps the database out of the hot path.
 */
class MenuService
{
    public function __construct(private readonly ProductLoader $loader) {}

    /** @return list<array<string,mixed>> */
    public function cards(Restaurant $restaurant): array
    {
        return CatalogCache::remember("menu:{$restaurant->id}", function () use ($restaurant) {
            $products = Product::query()
                ->where('restaurant_id', $restaurant->id)
                ->published()
                ->whereHas('category', fn ($q) => $q->where('is_active', true))
                ->with(array_merge(ProductLoader::BUILDER_RELATIONS, ['category']))
                ->orderBy(Category::select('sort')->whereColumn('categories.id', 'products.category_id'))
                ->orderBy('sort')->orderBy('id')
                ->get();

            return ProductCardResource::collection($products)->resolve();
        });
    }

    /** @return list<array<string,mixed>> */
    public function categories(Restaurant $restaurant): array
    {
        return CatalogCache::remember("categories:{$restaurant->id}", fn () => CategoryResource::collection(
            Category::where('restaurant_id', $restaurant->id)->where('is_active', true)
                ->withCount(['products' => fn ($q) => $q->published()])
                ->orderBy('sort')->get()
        )->resolve());
    }

    /**
     * @param  array{q?:string, category?:string, dietary?:list<string>, exclude_allergens?:list<string>,
     *               max_price?:int, max_calories?:int, flags?:list<string>, sort?:string}  $f
     */
    public function filter(Restaurant $restaurant, array $f): array
    {
        $cards = $this->cards($restaurant);
        $q = isset($f['q']) ? $this->normalize($f['q']) : '';

        $cards = array_filter($cards, function ($c) use ($f, $q) {
            if (! empty($f['category']) && ($c['category']['slug'] ?? null) !== $f['category']) {
                return false;
            }
            foreach ($f['dietary'] ?? [] as $d) {
                $ok = match ($d) {
                    'low_calorie' => $c['calories'] <= 500,
                    'high_protein' => $c['protein_g'] >= 30,
                    default => in_array($d, $c['dietary'], true),
                };
                if (! $ok) {
                    return false;
                }
            }
            if (array_intersect($f['exclude_allergens'] ?? [], $c['allergens'])) {
                return false;
            }
            if (isset($f['max_price']) && $c['price'] > $f['max_price']) {
                return false;
            }
            if (isset($f['max_calories']) && $c['calories'] > $f['max_calories']) {
                return false;
            }
            foreach ($f['flags'] ?? [] as $flag) {
                if (in_array($flag, ['popular', 'new', 'featured', 'customizable'], true) && empty($c['is_'.$flag])) {
                    return false;
                }
            }

            return $q === '' || $this->matches($q, $c['name'].' '.($c['short_description'] ?? '').' '.($c['category']['name'] ?? ''));
        });

        $cards = array_values($cards);
        usort($cards, match ($f['sort'] ?? null) {
            'price_asc' => fn ($a, $b) => $a['price'] <=> $b['price'],
            'price_desc' => fn ($a, $b) => $b['price'] <=> $a['price'],
            'calories' => fn ($a, $b) => $a['calories'] <=> $b['calories'],
            'popular' => fn ($a, $b) => [$b['is_popular'], $b['rating']['count'] ?? 0] <=> [$a['is_popular'], $a['rating']['count'] ?? 0],
            default => fn ($a, $b) => 0,
        });

        return $cards;
    }

    /** Products, categories and ingredients for the global search box. */
    public function search(Restaurant $restaurant, string $query): array
    {
        $q = $this->normalize($query);
        if (mb_strlen($q) < 2) {
            return ['products' => [], 'categories' => [], 'ingredients' => []];
        }

        $ingredients = CatalogCache::remember("search-ingredients:{$restaurant->id}", fn () => Ingredient::where('restaurant_id', $restaurant->id)
            ->where('is_available', true)->get()->map(fn ($i) => ['id' => $i->id, 'name' => $i->translate('name'), 'kind' => $i->kind])->all());

        $matchedIngredients = array_values(array_filter($ingredients, fn ($i) => $this->matches($q, $i['name'])));

        return [
            'products' => array_slice($this->filter($restaurant, ['q' => $query]), 0, 8),
            'categories' => array_values(array_filter($this->categories($restaurant), fn ($c) => $this->matches($q, $c['name']))),
            'ingredients' => array_slice($matchedIngredients, 0, 8),
        ];
    }

    private function normalize(string $s): string
    {
        $s = mb_strtolower(trim($s));
        $s = strtr($s, ['é' => 'e', 'è' => 'e', 'ñ' => 'n', 'á' => 'a', 'í' => 'i', 'ó' => 'o', 'ú' => 'u']);

        return preg_replace('/\s+/u', ' ', $s) ?? $s;
    }

    /** Substring match, or per-word typo tolerance (Levenshtein ≤ 1 for 4–6 chars, ≤ 2 above). */
    private function matches(string $query, string $haystack): bool
    {
        $hay = $this->normalize($haystack);
        if (str_contains($hay, $query)) {
            return true;
        }
        $words = preg_split('/[\s,\-]+/u', $hay) ?: [];
        foreach (explode(' ', $query) as $term) {
            $len = mb_strlen($term);
            if ($len < 4) {
                return false;
            }
            $max = $len <= 6 ? 1 : 2;
            $found = false;
            foreach ($words as $w) {
                if (str_starts_with($w, $term) || (strlen($w) < 255 && levenshtein($term, mb_substr($w, 0, $len + 1)) <= $max) || levenshtein($term, $w) <= $max) {
                    $found = true;
                    break;
                }
            }
            if (! $found) {
                return false;
            }
        }

        return true;
    }
}
