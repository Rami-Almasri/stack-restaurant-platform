<?php

namespace App\Http\Controllers\Api;

use App\Enums\OrderStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\ReviewResource;
use App\Models\AnalyticsEvent;
use App\Models\ContactMessage;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Review;
use App\Services\Builder\CatalogCache;
use App\Services\Payments\PaymentManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Reviews, contact form, analytics ingestion and payment webhooks. */
class EngagementController extends Controller
{
    /** Only customers with a delivered order containing the product may review it – once. */
    public function storeReview(Request $request, int $product): JsonResponse
    {
        $data = $request->validate([
            'rating' => ['required', 'integer', 'between:1,5'],
            'comment' => ['nullable', 'string', 'max:1000'],
        ]);
        $user = $request->user();
        $p = Product::where('restaurant_id', $this->restaurant()->id)->findOrFail($product);

        $orderId = OrderItem::query()
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->where('orders.user_id', $user->id)
            ->where('orders.status', OrderStatus::Delivered->value)
            ->where('order_items.product_id', $p->id)
            ->value('orders.id');
        abort_unless($orderId, 403, 'You can review dishes you\'ve ordered and received.');
        abort_if(Review::where('user_id', $user->id)->where('product_id', $p->id)->exists(), 409, 'You\'ve already reviewed this dish.');

        $review = DB::transaction(function () use ($user, $p, $orderId, $data) {
            $review = new Review(['rating' => $data['rating'], 'comment' => isset($data['comment']) ? trim(strip_tags($data['comment'])) : null]);
            $review->forceFill(['user_id' => $user->id, 'product_id' => $p->id, 'order_id' => $orderId, 'is_published' => true])->save();
            $stats = Review::where('product_id', $p->id)->where('is_published', true)->selectRaw('AVG(rating) avg, COUNT(*) cnt')->first();
            $p->forceFill(['rating_avg' => round((float) $stats->avg, 2), 'rating_count' => (int) $stats->cnt])->save();

            return $review;
        });
        CatalogCache::bump();

        return $this->ok(new ReviewResource($review->load('user')), 'Thanks for your review!', 201);
    }

    public function contact(Request $request): JsonResponse
    {
        $data = $request->validate([
            'topic' => ['required', 'in:order,payment,delivery,feedback,other'],
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:190'],
            'order_number' => ['nullable', 'string', 'max:20'],
            'message' => ['required', 'string', 'min:10', 'max:3000'],
        ]);
        ContactMessage::create(array_map(fn ($v) => is_string($v) ? trim(strip_tags($v)) : $v, $data) + ['user_id' => $request->user('sanctum')?->id]);

        return $this->ok(null, 'Thanks — we\'ll get back to you shortly.', 201);
    }

    /**
     * First-party analytics sink. The SPA only sends events after the visitor consented to
     * analytics cookies (see frontend analytics service). Unknown events are dropped.
     */
    public function analytics(Request $request): JsonResponse
    {
        $data = $request->validate([
            'session_id' => ['required', 'string', 'max:64'],
            'events' => ['required', 'array', 'max:50'],
            'events.*.name' => ['required', 'string', 'max:40'],
            'events.*.product_id' => ['nullable', 'integer'],
            'events.*.properties' => ['nullable', 'array'],
        ]);
        $allowed = config('stack.analytics.allowed_events');
        $userId = $request->user('sanctum')?->id;
        $now = now();
        $knownProducts = Product::whereIn('id', array_filter(array_column($data['events'], 'product_id')))->pluck('id')->flip();
        $rows = [];
        foreach ($data['events'] as $e) {
            if (! in_array($e['name'], $allowed, true)) {
                continue;
            }
            $props = $e['properties'] ?? [];
            $rows[] = [
                'name' => $e['name'],
                'session_id' => $data['session_id'],
                'user_id' => $userId,
                'product_id' => isset($e['product_id'], $knownProducts[$e['product_id']]) ? $e['product_id'] : null,
                'properties' => json_encode(array_slice($props, 0, 20)) ?: null,
                'created_at' => $now,
            ];
        }
        if ($rows) {
            AnalyticsEvent::insert($rows);
        }

        return $this->ok(['accepted' => count($rows)], status: 202);
    }

    public function webhook(Request $request, string $provider, PaymentManager $payments): JsonResponse
    {
        $result = $payments->gateway($provider)->handleWebhook($request);

        return response()->json(['received' => true, 'duplicate' => $result->duplicate]);
    }
}
