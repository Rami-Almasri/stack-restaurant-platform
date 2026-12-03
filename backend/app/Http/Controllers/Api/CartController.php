<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\CartItemRequest;
use App\Http\Resources\CartResource;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Product;
use App\Services\Ordering\CartService;
use App\Services\Pricing\CouponService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CartController extends Controller
{
    public function __construct(private readonly CartService $carts, private readonly CouponService $coupons) {}

    public function show(Request $request): JsonResponse
    {
        $cart = $this->carts->find($this->restaurant(), $request->header('X-Cart-Token'), $request->user('sanctum'));

        return $cart ? $this->present($request, $cart) : $this->ok(['token' => null, 'items' => [], 'saved_for_later' => [], 'item_count' => 0, 'quote' => null, 'coupon_code' => null, 'has_issues' => false]);
    }

    public function store(CartItemRequest $request): JsonResponse
    {
        $restaurant = $this->restaurant();
        $cart = $this->carts->findOrCreate($restaurant, $request->header('X-Cart-Token'), $request->user('sanctum'));
        $product = Product::where('restaurant_id', $restaurant->id)->published()->findOrFail($request->integer('product_id'));

        $item = $this->carts->add($cart, $product, $request->input('configuration'), $request->integer('quantity'), $request->input('notes'));

        return $this->present($request, $cart, ['added_item_id' => $item->id], 201);
    }

    public function update(CartItemRequest $request, int $item): JsonResponse
    {
        [$cart, $line] = $this->ownedItem($request, $item);
        $this->carts->update($line, $request->validated());

        return $this->present($request, $cart);
    }

    public function destroy(Request $request, int $item): JsonResponse
    {
        [$cart, $line] = $this->ownedItem($request, $item);
        $line->delete();

        return $this->present($request, $cart);
    }

    public function duplicate(Request $request, int $item): JsonResponse
    {
        [$cart, $line] = $this->ownedItem($request, $item);
        $this->carts->duplicate($line);

        return $this->present($request, $cart);
    }

    public function applyCoupon(Request $request): JsonResponse
    {
        $code = strtoupper(trim((string) $request->validate(['code' => ['required', 'string', 'max:40']])['code']));
        $cart = $this->carts->find($this->restaurant(), $request->header('X-Cart-Token'), $request->user('sanctum'));
        abort_unless($cart, 404, 'Cart not found.');

        $quote = $this->carts->quote($this->restaurant(), $cart->load('items.product.category'), $this->context($request), $request->user('sanctum'));
        // Validate strictly now so the customer gets the exact reason.
        $coupon = $this->coupons->find($this->restaurant(), $code);
        $this->coupons->evaluate($coupon, $quote ? array_values(array_filter($quote->lines, fn ($l, $i) => ! isset($quote->itemIssues[$i]), ARRAY_FILTER_USE_BOTH)) : [], $request->user('sanctum'), $request->input('phone'), null, $this->restaurant()->currency);

        $cart->forceFill(['coupon_code' => $coupon->code])->save();

        return $this->present($request, $cart, message: 'Code applied.');
    }

    public function removeCoupon(Request $request): JsonResponse
    {
        $cart = $this->carts->find($this->restaurant(), $request->header('X-Cart-Token'), $request->user('sanctum'));
        abort_unless($cart, 404, 'Cart not found.');
        $cart->forceFill(['coupon_code' => null])->save();

        return $this->present($request, $cart);
    }

    /** Live checkout quote for a given order type / zone (no side effects). */
    public function quote(Request $request): JsonResponse
    {
        $cart = $this->carts->find($this->restaurant(), $request->header('X-Cart-Token'), $request->user('sanctum'));
        abort_unless($cart, 404, 'Cart not found.');

        return $this->present($request, $cart);
    }

    private function context(Request $request): array
    {
        $data = $request->validate([
            'type' => ['nullable', 'in:delivery,pickup,dine_in'],
            'zone_id' => ['nullable', 'integer'],
            'latitude' => ['nullable', 'numeric'],
            'longitude' => ['nullable', 'numeric'],
            'phone' => ['nullable', 'string', 'max:32'],
        ]);

        return [
            'type' => $data['type'] ?? null,
            'zone_id' => isset($data['zone_id']) ? (int) $data['zone_id'] : null,
            'latitude' => isset($data['latitude']) ? (float) $data['latitude'] : null,
            'longitude' => isset($data['longitude']) ? (float) $data['longitude'] : null,
            'phone' => $data['phone'] ?? null,
        ];
    }

    /** @return array{0: Cart, 1: CartItem} */
    private function ownedItem(Request $request, int $itemId): array
    {
        $cart = $this->carts->find($this->restaurant(), $request->header('X-Cart-Token'), $request->user('sanctum'));
        abort_unless($cart, 404, 'Cart not found.');
        $item = $cart->items()->with('product')->findOrFail($itemId);
        $item->setRelation('cart', $cart);

        return [$cart, $item];
    }

    private function present(Request $request, Cart $cart, array $extra = [], int $status = 200, ?string $message = null): JsonResponse
    {
        $restaurant = $this->restaurant();
        $cart = $this->carts->loadForDisplay($cart);
        $quote = $this->carts->quote($restaurant, $cart, $this->context($request), $request->user('sanctum'));
        $data = (new CartResource($cart, $quote, $this->carts->savedLines($cart)))->resolve($request) + $extra;

        return $this->ok($data, $message, $status);
    }
}
