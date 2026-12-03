<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\AddressResource;
use App\Http\Resources\ProductCardResource;
use App\Http\Resources\SavedBuildResource;
use App\Jobs\ProcessDataRequest;
use App\Models\Address;
use App\Models\DataRequest;
use App\Models\Product;
use App\Models\SavedBuild;
use App\Services\Builder\ConfigurationResolver;
use App\Services\Builder\ProductLoader;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Customer self-service: addresses, favourites, saved creations, notifications, privacy. */
class AccountController extends Controller
{
    // ── Addresses ────────────────────────────────────────────────────────────────────────
    public function addresses(Request $request): JsonResponse
    {
        return $this->ok(AddressResource::collection($request->user()->addresses()->orderByDesc('is_default')->latest()->get()));
    }

    public function storeAddress(Request $request): JsonResponse
    {
        $address = DB::transaction(function () use ($request) {
            $data = $this->validateAddress($request);
            $user = $request->user();
            $first = ! $user->addresses()->exists();
            if (($data['is_default'] ?? false) || $first) {
                $user->addresses()->update(['is_default' => false]);
                $data['is_default'] = true;
            }

            return $user->addresses()->create($data);
        });

        return $this->ok(new AddressResource($address), 'Address saved.', 201);
    }

    public function updateAddress(Request $request, Address $address): JsonResponse
    {
        abort_unless($address->user_id === $request->user()->id, 404);
        $data = $this->validateAddress($request, partial: true);
        DB::transaction(function () use ($request, $address, $data) {
            if ($data['is_default'] ?? false) {
                $request->user()->addresses()->whereKeyNot($address->id)->update(['is_default' => false]);
            }
            $address->update($data);
        });

        return $this->ok(new AddressResource($address), 'Address updated.');
    }

    public function destroyAddress(Request $request, Address $address): JsonResponse
    {
        abort_unless($address->user_id === $request->user()->id, 404);
        $address->delete();

        return $this->ok(null, 'Address removed.');
    }

    // ── Favourite products ───────────────────────────────────────────────────────────────
    public function favorites(Request $request): JsonResponse
    {
        $products = $request->user()->favoriteProducts()->published()
            ->with(array_merge(ProductLoader::BUILDER_RELATIONS, ['category']))->get();

        return $this->ok(ProductCardResource::collection($products));
    }

    public function toggleFavorite(Request $request, int $product): JsonResponse
    {
        $p = Product::where('restaurant_id', $this->restaurant()->id)->findOrFail($product);
        $result = $request->user()->favoriteProducts()->toggle([$p->id => ['created_at' => now()]]);

        return $this->ok(['favorite' => in_array($p->id, $result['attached'], true)]);
    }

    // ── Saved creations ──────────────────────────────────────────────────────────────────
    public function builds(Request $request): JsonResponse
    {
        $builds = $request->user()->savedBuilds()->where('is_favorite', true)->with(['product.category', 'user'])->latest()->get();

        return $this->ok(SavedBuildResource::collection($builds));
    }

    public function storeBuild(Request $request, ConfigurationResolver $resolver, ProductLoader $loader): JsonResponse
    {
        $data = $request->validate([
            'product_id' => ['required', 'integer'],
            'name' => ['required', 'string', 'max:60'],
            'configuration' => ['required', 'array'],
        ]);
        $product = $loader->load(Product::where('restaurant_id', $this->restaurant()->id)->findOrFail($data['product_id']));
        $resolved = $resolver->resolveOrFail($product, $data['configuration']);

        $build = $request->user()->savedBuilds()->create([
            'product_id' => $product->id,
            'name' => strip_tags($data['name']),
            'configuration' => $resolved->normalizedConfiguration,
            'is_favorite' => true,
        ]);

        return $this->ok(new SavedBuildResource($build->load(['product.category', 'user'])), 'Saved to your creations.', 201);
    }

    public function updateBuild(Request $request, SavedBuild $build): JsonResponse
    {
        abort_unless($build->user_id === $request->user()->id, 404);
        $build->update(['name' => strip_tags($request->validate(['name' => ['required', 'string', 'max:60']])['name'])]);

        return $this->ok(new SavedBuildResource($build->load(['product.category', 'user'])));
    }

    public function destroyBuild(Request $request, SavedBuild $build): JsonResponse
    {
        abort_unless($build->user_id === $request->user()->id, 404);
        $build->delete();

        return $this->ok(null, 'Creation deleted.');
    }

    // ── In-app notifications ─────────────────────────────────────────────────────────────
    public function notifications(Request $request): JsonResponse
    {
        $user = $request->user();

        return $this->ok([
            'unread' => $user->unreadNotifications()->count(),
            'items' => $user->notifications()->latest()->limit(30)->get()->map(fn ($n) => [
                'id' => $n->id, 'data' => $n->data, 'read' => $n->read_at !== null, 'created_at' => $n->created_at->toIso8601String(),
            ]),
        ]);
    }

    public function readNotifications(Request $request): JsonResponse
    {
        $request->user()->unreadNotifications->markAsRead();

        return $this->ok(null);
    }

    // ── Privacy (GDPR-style) ─────────────────────────────────────────────────────────────
    public function requestExport(Request $request): JsonResponse
    {
        $dr = DataRequest::create(['user_id' => $request->user()->id, 'email' => $request->user()->email, 'type' => 'export']);
        ProcessDataRequest::dispatch($dr);

        return $this->ok(null, 'We\'re preparing your data. You\'ll receive an email with a download link.', 202);
    }

    public function deleteAccount(Request $request): JsonResponse
    {
        $request->validate(['password' => ['required', 'current_password:sanctum']]);
        $user = $request->user();
        $dr = DataRequest::create(['user_id' => $user->id, 'email' => $user->email, 'type' => 'delete']);
        ProcessDataRequest::dispatchSync($dr);

        return $this->ok(null, 'Your account has been deleted.');
    }

    private function validateAddress(Request $request, bool $partial = false): array
    {
        $req = $partial ? 'sometimes' : 'required';
        $data = $request->validate([
            'label' => [$req, 'in:home,work,other'],
            'recipient_name' => [$req, 'string', 'max:120'],
            'phone' => [$req, 'string', 'max:32'],
            'line1' => [$req, 'string', 'max:255'],
            'building' => ['nullable', 'string', 'max:64'],
            'floor' => ['nullable', 'string', 'max:16'],
            'apartment' => ['nullable', 'string', 'max:32'],
            'city' => ['nullable', 'string', 'max:96'],
            'notes' => ['nullable', 'string', 'max:500'],
            'delivery_instructions' => ['nullable', 'string', 'max:500'],
            'latitude' => ['nullable', 'numeric', 'between:-90,90'],
            'longitude' => ['nullable', 'numeric', 'between:-180,180'],
            'is_default' => ['sometimes', 'boolean'],
        ]);

        return array_map(fn ($v) => is_string($v) ? trim(strip_tags($v)) : $v, $data);
    }
}
