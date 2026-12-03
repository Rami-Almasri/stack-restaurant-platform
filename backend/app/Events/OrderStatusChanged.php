<?php

namespace App\Events;

use App\Models\Order;
use App\Support\Broadcast\OrderPayload;
use Illuminate\Broadcasting\Channel;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Contracts\Events\ShouldDispatchAfterCommit;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class OrderStatusChanged implements ShouldBroadcast, ShouldDispatchAfterCommit
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(public Order $order) {}

    public function broadcastOn(): array
    {
        $channels = [
            new PrivateChannel('kitchen.'.$this->order->restaurant_id),
            // Tracking token is an unguessable UUID shared only with the customer; payload has no PII.
            new Channel('order.'.$this->order->tracking_token),
        ];
        if ($this->order->driver_id) {
            $channels[] = new PrivateChannel('driver.'.$this->order->driver_id);
        }

        return $channels;
    }

    public function broadcastAs(): string
    {
        return 'order.status';
    }

    public function broadcastWith(): array
    {
        return ['order' => OrderPayload::kitchen($this->order), 'tracking' => OrderPayload::tracking($this->order)];
    }
}
