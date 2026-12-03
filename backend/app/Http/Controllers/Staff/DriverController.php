<?php

namespace App\Http\Controllers\Staff;

use App\Enums\OrderStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\AdminOrderResource;
use App\Models\Order;
use App\Services\Ordering\OrderStatusService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Delivery driver: only orders assigned to the signed-in driver. */
class DriverController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $orders = Order::where('driver_id', $request->user()->id)
            ->where(fn ($q) => $q->whereIn('status', ['ready', 'out_for_delivery'])
                ->orWhere(fn ($q) => $q->where('status', 'delivered')->where('completed_at', '>=', now()->subHours(12))))
            ->with(['items', 'restaurant', 'zone', 'driver'])
            ->orderByRaw("CASE status WHEN 'out_for_delivery' THEN 0 WHEN 'ready' THEN 1 ELSE 2 END")
            ->orderBy('ready_at')
            ->get();

        return $this->ok(AdminOrderResource::collection($orders));
    }

    public function updateStatus(Request $request, Order $order, OrderStatusService $service): JsonResponse
    {
        abort_unless($order->driver_id === $request->user()->id, 404);
        $data = $request->validate(['status' => ['required', Rule::in([OrderStatus::OutForDelivery->value, OrderStatus::Delivered->value])]]);
        $order = $service->transition($order, OrderStatus::from($data['status']), $request->user());

        return $this->ok(new AdminOrderResource($order->load(['items', 'restaurant', 'zone', 'driver'])));
    }
}
