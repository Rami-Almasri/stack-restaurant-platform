<?php

namespace App\Notifications;

use App\Enums\OrderStatus;
use App\Models\Order;
use App\Models\User;
use App\Notifications\Channels\WhatsAppChannel;
use App\Support\Money;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Transactional order updates to the customer (always sent; channels follow preferences). */
class OrderUpdateNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public Order $order, public string $event) {}

    public function via(object $notifiable): array
    {
        $channels = [];
        $isUser = $notifiable instanceof User;
        if (! $isUser || $notifiable->wantsNotification('email')) {
            $channels[] = 'mail';
        }
        if ($isUser) {
            $channels[] = 'database';
        }
        if (WhatsAppChannel::enabled() && (! $isUser || $notifiable->wantsNotification('whatsapp'))) {
            $channels[] = WhatsAppChannel::class;
        }

        return $channels;
    }

    public function headline(): string
    {
        $n = $this->order->number;

        return match ($this->event) {
            'placed' => "We've received your order #$n",
            'paid' => "Payment received for order #$n",
            'payment_failed' => "Payment for order #$n didn't go through",
            default => match (OrderStatus::from($this->event)) {
                OrderStatus::Confirmed => "Order #$n confirmed — the kitchen has it",
                OrderStatus::Preparing => "Order #$n is being prepared",
                OrderStatus::Ready => $this->order->type->value === 'delivery' ? "Order #$n is packed and waiting for the driver" : "Order #$n is ready to collect",
                OrderStatus::OutForDelivery => "Order #$n is on its way",
                OrderStatus::Delivered => "Order #$n delivered — enjoy!",
                OrderStatus::Cancelled => "Order #$n was cancelled",
                OrderStatus::Rejected => "Order #$n couldn't be accepted",
                OrderStatus::Refunded => "Order #$n has been refunded",
                default => "Update on order #$n",
            },
        };
    }

    public function toMail(object $notifiable): MailMessage
    {
        $url = rtrim(config('stack.frontend_url'), '/').'/orders/'.$this->order->tracking_token;
        $mail = (new MailMessage)->subject($this->headline())->greeting($this->headline());

        if ($this->event === 'placed') {
            $this->order->loadMissing('items');
            foreach ($this->order->items as $item) {
                $mail->line("{$item->quantity} × {$item->product_name} — ".Money::format($item->line_total, $this->order->currency));
            }
            $mail->line('Total: '.Money::format($this->order->total, $this->order->currency));
        }

        return $mail->action('Track your order', $url)->line('Thank you for ordering with '.config('app.name').'.');
    }

    public function toArray(object $notifiable): array
    {
        return [
            'order_id' => $this->order->id,
            'number' => $this->order->number,
            'tracking_token' => $this->order->tracking_token,
            'event' => $this->event,
            'title' => $this->headline(),
        ];
    }

    public function toWhatsApp(object $notifiable): string
    {
        return $this->headline().' '.rtrim(config('stack.frontend_url'), '/').'/orders/'.$this->order->tracking_token;
    }
}
