<?php

namespace App\Http\Controllers\Admin;

use App\Enums\OrderStatus;
use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Http\Resources\AdminOrderResource;
use App\Models\Order;
use App\Models\User;
use App\Services\Ordering\OrderStatusService;
use App\Services\Support\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class OrderController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $f = $request->validate([
            'q' => ['nullable', 'string', 'max:80'],
            'status' => ['nullable', Rule::enum(OrderStatus::class)],
            'type' => ['nullable', 'in:delivery,pickup,dine_in'],
            'payment_status' => ['nullable', 'in:pending,paid,failed,refunded'],
            'from' => ['nullable', 'date'], 'to' => ['nullable', 'date'],
            'per_page' => ['nullable', 'integer', 'min:5', 'max:100'],
        ]);

        $query = Order::where('restaurant_id', $this->restaurant()->id)
            ->with(['items', 'restaurant', 'zone', 'driver'])
            ->when($f['status'] ?? null, fn ($q, $v) => $q->where('status', $v))
            ->when($f['type'] ?? null, fn ($q, $v) => $q->where('type', $v))
            ->when($f['payment_status'] ?? null, fn ($q, $v) => $q->where('payment_status', $v))
            ->when($f['from'] ?? null, fn ($q, $v) => $q->where('placed_at', '>=', $v))
            ->when($f['to'] ?? null, fn ($q, $v) => $q->where('placed_at', '<=', $v.' 23:59:59'))
            ->when($f['q'] ?? null, fn ($q, $v) => $q->where(fn ($q) => $q->where('number', ltrim($v, '#'))
                ->orWhere('customer_name', 'like', "%$v%")->orWhere('customer_phone', 'like', "%$v%")->orWhere('customer_email', 'like', "%$v%")))
            ->latest('placed_at');

        return $this->paginated($query->paginate($f['per_page'] ?? 20), AdminOrderResource::class);
    }

    public function show(Order $order): JsonResponse
    {
        $this->scope($order);

        return $this->ok(new AdminOrderResource($order->load(['items', 'statusHistory.user', 'payments', 'restaurant', 'zone', 'driver'])));
    }

    /** Staff-only fields: priority, internal notes, driver assignment. */
    public function update(Request $request, Order $order, AuditLogger $audit): JsonResponse
    {
        $this->scope($order);
        $data = $request->validate([
            'priority' => ['sometimes', 'in:normal,high'],
            'internal_notes' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'driver_id' => ['sometimes', 'nullable', 'integer', Rule::exists('users', 'id')->where('role', Role::Driver->value)],
        ]);
        $order->forceFill($data);
        $changes = AuditLogger::diff($order);
        $order->save();
        if ($changes) {
            $audit->log('order.updated', $order, $changes, '#'.$order->number);
        }

        return $this->show($order);
    }

    public function updateStatus(Request $request, Order $order, OrderStatusService $service): JsonResponse
    {
        $this->scope($order);
        $data = $request->validate(['status' => ['required', Rule::enum(OrderStatus::class)], 'note' => ['nullable', 'string', 'max:255']]);
        $service->transition($order, OrderStatus::from($data['status']), $request->user(), $data['note'] ?? null);

        return $this->show($order->fresh());
    }

    public function drivers(): JsonResponse
    {
        return $this->ok(User::where('role', Role::Driver->value)->orderBy('name')->get(['id', 'name', 'phone']));
    }

    /** Printable receipt / kitchen ticket data (rendered client-side, print CSS). */
    public function receipt(Order $order): JsonResponse
    {
        $this->scope($order);
        $r = $this->restaurant();

        return $this->ok([
            'restaurant' => ['name' => $r->name, 'address' => $r->address, 'phone' => $r->phone, 'timezone' => $r->timezone],
            'order' => (new AdminOrderResource($order->load(['items', 'payments', 'restaurant', 'zone', 'driver'])))->resolve(),
        ]);
    }

    private function scope(Order $order): void
    {
        abort_unless($order->restaurant_id === $this->restaurant()->id, 404);
    }
}
