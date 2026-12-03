<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\BuilderResource;
use App\Http\Resources\ProductResource;
use App\Http\Resources\ReviewResource;
use App\Models\Product;
use App\Services\Builder\CatalogCache;
use App\Services\Builder\MenuService;
use App\Services\Builder\ProductLoader;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MenuController extends Controller
{
    public function __construct(private readonly MenuService $menu, private readonly ProductLoader $loader) {}

    public function categories(): JsonResponse
    {
        return $this->ok($this->menu->categories($this->restaurant()));
    }

    public function index(Request $request): JsonResponse
    {
        $f = $request->validate([
            'q' => ['nullable', 'string', 'max:80'],
            'category' => ['nullable', 'string', 'max:80'],
            'dietary' => ['nullable', 'array'], 'dietary.*' => ['string', 'in:vegetarian,vegan,halal,spicy,gluten_free,low_calorie,high_protein'],
            'exclude_allergens' => ['nullable', 'array'], 'exclude_allergens.*' => ['string', 'max:32'],
            'flags' => ['nullable', 'array'], 'flags.*' => ['string', 'in:popular,new,featured,customizable'],
            'max_price' => ['nullable', 'integer', 'min:0'],
            'max_calories' => ['nullable', 'integer', 'min:0'],
            'sort' => ['nullable', 'in:price_asc,price_desc,calories,popular'],
        ]);

        return $this->ok($this->menu->filter($this->restaurant(), $f));
    }

    public function search(Request $request): JsonResponse
    {
        $q = (string) $request->validate(['q' => ['required', 'string', 'max:80']])['q'];

        return $this->ok($this->menu->search($this->restaurant(), $q));
    }

    public function show(string $slug): JsonResponse
    {
        $restaurant = $this->restaurant();

        return $this->ok(CatalogCache::remember("product:{$restaurant->id}:$slug", function () use ($restaurant, $slug) {
            $product = $this->find($restaurant->id, $slug);
            $product->load(['category', 'recommendations' => fn ($q) => $q->published()->with(array_merge(ProductLoader::BUILDER_RELATIONS, ['category']))]);

            return (new ProductResource($product))->resolve();
        }));
    }

    public function builder(string $slug): JsonResponse
    {
        $restaurant = $this->restaurant();

        return $this->ok(CatalogCache::remember("builder:{$restaurant->id}:$slug", function () use ($restaurant, $slug) {
            $product = $this->find($restaurant->id, $slug);

            return (new BuilderResource($product))->resolve();
        }));
    }

    public function reviews(string $slug): JsonResponse
    {
        $product = Product::where('restaurant_id', $this->restaurant()->id)->where('slug', $slug)->firstOrFail();
        $page = $product->reviews()->where('is_published', true)->with('user:id,name')->latest()->paginate(10);

        return $this->paginated($page, ReviewResource::class);
    }

    private function find(int $restaurantId, string $slug): Product
    {
        return $this->loader->load(
            Product::where('restaurant_id', $restaurantId)->where('slug', $slug)->published()->firstOrFail()
        );
    }
}
