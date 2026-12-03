<?php

namespace App\Http\Controllers\Staff;

use App\Enums\OrderStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\KitchenOrderResource;
use App\Models\Order;
use App\Services\Ordering\OrderStatusService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Kitchen display system: active orders + recently completed, and status progression. */
class KitchenController extends Controller
{
    private const COMPLETED_WINDOW_HOURS = 3;

    public function index(): JsonResponse
    {
        $restaurant = $this->restaurant();
        $orders = Order::where('restaurant_id', $restaurant->id)
            ->where(fn ($q) => $q->whereIn('status', ['pending', 'confirmed', 'preparing', 'ready'])
                ->orWhere(fn ($q) => $q->whereIn('status', ['out_for_delivery', 'delivered'])
                    ->where('updated_at', '>=', now()->subHours(self::COMPLETED_WINDOW_HOURS))))
            ->with('items')
            ->orderByRaw("CASE WHEN priority = 'high' THEN 0 ELSE 1 END")
            ->orderBy('placed_at')
            ->limit(200)
            ->get();

        return $this->ok(KitchenOrderResource::collection($orders));
    }

    public function updateStatus(Request $request, Order $order, OrderStatusService $service): JsonResponse
    {
        abort_unless($order->restaurant_id === $this->restaurant()->id, 404);
        $data = $request->validate([
            'status' => ['required', Rule::enum(OrderStatus::class)],
            'note' => ['nullable', 'string', 'max:255'],
        ]);
        $order = $service->transition($order, OrderStatus::from($data['status']), $request->user(), $data['note'] ?? null);

        return $this->ok(new KitchenOrderResource($order->load('items')));
    }
}
