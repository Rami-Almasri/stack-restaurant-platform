<?php

namespace App\Support\Broadcast;

use App\Http\Resources\KitchenOrderResource;
use App\Models\Order;

/** Payloads pushed over websockets. Public tracking payload carries no personal data. */
final class OrderPayload
{
    public static function kitchen(Order $order): array
    {
        $order->loadMissing('items');

        return (new KitchenOrderResource($order))->resolve();
    }

    public static function tracking(Order $order): array
    {
        return [
            'number' => $order->number,
            'status' => $order->status->value,
            'payment_status' => $order->payment_status->value,
            'estimated_ready_at' => $order->estimated_ready_at?->toIso8601String(),
            'updated_at' => now()->toIso8601String(),
        ];
    }
}
