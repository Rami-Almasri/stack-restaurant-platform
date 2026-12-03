<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\SavedBuildResource;
use App\Models\Product;
use App\Models\SavedBuild;
use App\Services\Builder\ConfigurationResolver;
use App\Services\Builder\ProductLoader;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Server-side price check + shareable creations. */
class BuildController extends Controller
{
    public function __construct(private readonly ConfigurationResolver $resolver, private readonly ProductLoader $loader) {}

    /** Authoritative price/validation for a configuration (the builder calls this before add-to-cart). */
    public function price(Request $request): JsonResponse
    {
        $data = $request->validate([
            'product_id' => ['required', 'integer'],
            'quantity' => ['nullable', 'integer', 'min:1', 'max:20'],
            'configuration' => ['nullable', 'array'],
        ]);
        $product = $this->loader->load(Product::where('restaurant_id', $this->restaurant()->id)->findOrFail($data['product_id']));
        $resolved = $this->resolver->resolve($product, $data['configuration'] ?? null, $data['quantity'] ?? 1);

        return $this->ok([
            'valid' => $resolved->isValid(),
            'issues' => $resolved->issues,
            'base_price' => $resolved->basePrice,
            'options_price' => $resolved->optionsPrice,
            'unit_price' => $resolved->unitPrice(),
            'nutrition' => $resolved->nutrition,
            'allergens' => $resolved->allergens,
            'configuration' => $resolved->normalizedConfiguration,
        ]);
    }

    /** Create a share link (guests allowed). */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'product_id' => ['required', 'integer'],
            'name' => ['nullable', 'string', 'max:60'],
            'configuration' => ['required', 'array'],
        ]);
        $product = $this->loader->load(Product::where('restaurant_id', $this->restaurant()->id)->findOrFail($data['product_id']));
        $resolved = $this->resolver->resolveOrFail($product, $data['configuration']);

        $build = SavedBuild::create([
            'user_id' => $request->user('sanctum')?->id,
            'product_id' => $product->id,
            'name' => strip_tags($data['name'] ?? $product->translate('name')),
            'configuration' => $resolved->normalizedConfiguration,
            'is_favorite' => false,
        ]);

        return $this->ok(new SavedBuildResource($build->load('product.category', 'user')), status: 201);
    }

    public function show(string $token): JsonResponse
    {
        $build = SavedBuild::where('share_token', $token)->with(['product.category', 'user'])->firstOrFail();
        $build->increment('views');

        return $this->ok(new SavedBuildResource($build));
    }
}
