<?php

namespace App\Services\Ordering;

use App\Exceptions\DomainException;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Product;
use App\Models\Restaurant;
use App\Models\User;
use App\Services\Builder\ConfigurationResolver;
use App\Services\Builder\ProductLoader;
use Illuminate\Support\Str;

/**
 * Server-side cart. Guests are identified by an opaque UUID token (X-Cart-Token header); signed-in
 * customers' guest carts are claimed on first use. Configurations are validated when added, and
 * re-priced on every read, so an admin price/availability change is reflected immediately.
 */
class CartService
{
    public const MAX_ITEM_QUANTITY = 20;
    public const MAX_LINES = 40;

    public function __construct(
        private readonly ConfigurationResolver $resolver,
        private readonly ProductLoader $loader,
        private readonly CheckoutCalculator $calculator,
    ) {}

    public function find(Restaurant $restaurant, ?string $token, ?User $user): ?Cart
    {
        $cart = null;
        if ($token && Str::isUuid($token)) {
            $cart = Cart::where('restaurant_id', $restaurant->id)->where('token', $token)->whereNull('converted_at')->first();
            if ($cart && $cart->user_id && $cart->user_id !== $user?->id) {
                $cart = null; // another customer's cart – never expose it
            }
        }
        if (! $cart && $user) {
            $cart = Cart::where('restaurant_id', $restaurant->id)->where('user_id', $user->id)->whereNull('converted_at')->latest('id')->first();
        }
        if ($cart && $user && ! $cart->user_id) {
            $cart->forceFill(['user_id' => $user->id])->save();
        }

        return $cart;
    }

    public function findOrCreate(Restaurant $restaurant, ?string $token, ?User $user): Cart
    {
        return $this->find($restaurant, $token, $user) ?? Cart::create([
            'token' => (string) Str::uuid(),
            'restaurant_id' => $restaurant->id,
            'user_id' => $user?->id,
        ]);
    }

    public function add(Cart $cart, Product $product, ?array $configuration, int $quantity, ?string $notes): CartItem
    {
        if ($cart->items()->count() >= self::MAX_LINES) {
            throw new DomainException('Your cart is full.', 'cart_full');
        }
        $resolved = $this->resolver->resolveOrFail($product, $configuration, $quantity);

        $item = new CartItem([
            'product_id' => $product->id,
            'quantity' => min($quantity, self::MAX_ITEM_QUANTITY),
            'configuration' => $resolved->normalizedConfiguration,
            'notes' => $notes,
        ]);
        $cart->items()->save($item);
        $cart->touch();

        return $item;
    }

    public function update(CartItem $item, array $data): CartItem
    {
        if (array_key_exists('configuration', $data) || array_key_exists('quantity', $data)) {
            $product = $this->loader->load($item->product);
            $qty = (int) ($data['quantity'] ?? $item->quantity);
            $resolved = $this->resolver->resolveOrFail($product, $data['configuration'] ?? $item->configuration, $qty);
            $item->configuration = $resolved->normalizedConfiguration;
            $item->quantity = min($qty, self::MAX_ITEM_QUANTITY);
        }
        if (array_key_exists('notes', $data)) {
            $item->notes = $data['notes'];
        }
        if (array_key_exists('saved_for_later', $data)) {
            $item->saved_for_later = (bool) $data['saved_for_later'];
        }
        $item->save();
        $item->cart->touch();

        return $item;
    }

    public function duplicate(CartItem $item): CartItem
    {
        $copy = $item->replicate(['saved_for_later']);
        $copy->saved_for_later = false;
        $copy->save();

        return $copy;
    }

    /** Price the cart for display (non-strict: invalid lines are reported, not thrown). */
    public function quote(Restaurant $restaurant, Cart $cart, array $context, ?User $user): ?CheckoutQuote
    {
        $items = $cart->items->where('saved_for_later', false)->values();
        if ($items->isEmpty()) {
            return null;
        }

        return $this->calculator->calculate($restaurant, $items->map(fn ($i) => [
            'product_id' => $i->product_id, 'quantity' => $i->quantity, 'configuration' => $i->configuration,
            'notes' => $i->notes, 'cart_item_id' => $i->id,
        ])->all(), $context + ['coupon_code' => $cart->coupon_code], $user, strict: false);
    }

    /** Resolve saved-for-later lines (for display prices only). */
    public function savedLines(Cart $cart): array
    {
        $lines = [];
        foreach ($cart->items->where('saved_for_later', true)->values() as $i => $item) {
            $resolved = $this->resolver->resolve($this->loader->load($item->product), $item->configuration, $item->quantity);
            $lines[$i] = new \App\Services\Pricing\PricedLine($resolved, $item->quantity);
        }

        return $lines;
    }

    public function loadForDisplay(Cart $cart): Cart
    {
        return $cart->load(['items.product.category']);
    }
}
