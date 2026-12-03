<?php

namespace App\Http\Controllers\Api;

use App\Enums\OrderStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\PlaceOrderRequest;
use App\Http\Resources\OrderResource;
use App\Models\Order;
use App\Models\Product;
use App\Services\Builder\ConfigurationResolver;
use App\Services\Builder\ProductLoader;
use App\Services\Ordering\CartService;
use App\Services\Ordering\OrderService;
use App\Services\Ordering\OrderStatusService;
use App\Services\Payments\PaymentManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class OrderController extends Controller
{
    public function __construct(
        private readonly OrderService $orders,
        private readonly CartService $carts,
        private readonly PaymentManager $payments,
    ) {}

    /**
     * POST /orders  — requires an Idempotency-Key header (client generates one per checkout attempt).
     */
    public function store(PlaceOrderRequest $request): JsonResponse
    {
        $key = (string) $request->header('Idempotency-Key');
        abort_unless(preg_match('/^[A-Za-z0-9\-_]{8,80}$/', $key), 400, 'A valid Idempotency-Key header is required.');

        $restaurant = $this->restaurant();
        $user = $request->user('sanctum');

        // A retried request (double click, flaky network) returns the original order, even though
        // the cart has since been converted.
        if ($existing = $this->orders->findByIdempotencyKey($restaurant, $key, $user)) {
            ['order' => $order, 'created' => $created] = ['order' => $existing, 'created' => false];
        } else {
            $cart = $this->carts->find($restaurant, $request->header('X-Cart-Token'), $user);
            abort_unless($cart, 422, __('checkout.cart_empty'));
            $cart->load('items');
            ['order' => $order, 'created' => $created] = $this->orders->place($restaurant, $cart, $request->validated(), $user, $key);
        }

        // External payment call happens after the DB transaction has committed.
        $checkoutUrl = null;
        $payment = $order->payments()->first();
        if ($payment && $payment->status->value === 'pending') {
            $checkoutUrl = $this->payments->gateway($order->payment_method)->startCheckout($order, $payment);
        }

        $order->load(['items', 'statusHistory', 'restaurant', 'zone', 'payments']);

        return $this->ok(
            (new OrderResource($order))->resolve($request) + ['checkout_url' => $checkoutUrl],
            $created ? 'Order placed.' : 'Order already placed.',
            $created ? 201 : 200,
        );
    }

    /** Public tracking by unguessable token (guests + receipts). */
    public function track(string $token): JsonResponse
    {
        $order = Order::where('tracking_token', $token)->with(['items', 'statusHistory', 'restaurant', 'zone', 'payments'])->firstOrFail();

        return $this->ok(new OrderResource($order));
    }

    /** Resume online payment for a pending order. */
    public function pay(string $token): JsonResponse
    {
        $order = Order::where('tracking_token', $token)->firstOrFail();
        abort_if($order->payment_status->value === 'paid', 409, 'This order is already paid.');
        $payment = $order->payments()->firstOrFail();

        return $this->ok(['checkout_url' => $this->payments->gateway($order->payment_method)->startCheckout($order, $payment)]);
    }

    public function index(Request $request): JsonResponse
    {
        $page = $request->user()->orders()->with(['items', 'restaurant', 'zone'])->latest('placed_at')->paginate(10);

        return $this->paginated($page, OrderResource::class);
    }

    public function show(Request $request, Order $order): JsonResponse
    {
        $this->authorize('view', $order);

        return $this->ok(new OrderResource($order->load(['items', 'statusHistory', 'restaurant', 'zone', 'payments'])));
    }

    public function cancel(Request $request, Order $order, OrderStatusService $status): JsonResponse
    {
        $this->authorize('view', $order);
        $status->transition($order, OrderStatus::Cancelled, $request->user(), 'Cancelled by customer');

        return $this->ok(new OrderResource($order->fresh(['items', 'statusHistory', 'restaurant', 'zone', 'payments'])), 'Order cancelled.');
    }

    /**
     * Re-order: put every item of a past order back into the cart. Items that can no longer be
     * made exactly (ingredient gone, option removed) are reported instead of silently changed.
     */
    public function reorder(Request $request, Order $order, ConfigurationResolver $resolver, ProductLoader $loader): JsonResponse
    {
        $this->authorize('view', $order);
        $restaurant = $this->restaurant();
        $cart = $this->carts->findOrCreate($restaurant, $request->header('X-Cart-Token'), $request->user());

        $added = [];
        $problems = [];
        foreach ($order->items as $item) {
            $product = $item->product_id ? Product::where('restaurant_id', $restaurant->id)->published()->find($item->product_id) : null;
            if (! $product) {
                $problems[] = ['item' => $item->product_name, 'issues' => [['code' => 'product_unavailable', 'message' => __('builder.product_unavailable', ['product' => $item->product_name])]]];

                continue;
            }
            $resolved = $resolver->resolve($loader->load($product), $item->configuration, $item->quantity);
            if (! $resolved->isValid()) {
                $problems[] = ['item' => $item->product_name, 'product_slug' => $product->slug, 'configuration' => $item->configuration, 'issues' => $resolved->issues];

                continue;
            }
            $added[] = $this->carts->add($cart, $product, $item->configuration, $item->quantity, $item->notes)->id;
        }

        return $this->ok(['cart_token' => $cart->token, 'added' => count($added), 'problems' => $problems],
            $problems ? 'Some items need your attention.' : 'Added to your cart.');
    }
}
