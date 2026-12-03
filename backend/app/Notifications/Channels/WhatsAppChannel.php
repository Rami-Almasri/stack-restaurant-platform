<?php

namespace App\Notifications\Channels;

use Illuminate\Notifications\Notification;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Optional WhatsApp Cloud API channel. Active only when WHATSAPP_TOKEN and
 * WHATSAPP_PHONE_NUMBER_ID are configured (see config/services.php). Notifications opt in by
 * implementing toWhatsApp(); the notifiable provides routeNotificationForWhatsApp().
 */
class WhatsAppChannel
{
    public static function enabled(): bool
    {
        return filled(config('services.whatsapp.token')) && filled(config('services.whatsapp.phone_number_id'));
    }

    public function send(object $notifiable, Notification $notification): void
    {
        if (! self::enabled() || ! method_exists($notification, 'toWhatsApp')) {
            return;
        }
        $to = $notifiable->routeNotificationFor('whatsapp', $notification);
        if (! $to) {
            return;
        }

        $response = Http::withToken(config('services.whatsapp.token'))
            ->timeout(10)
            ->post(sprintf('https://graph.facebook.com/v20.0/%s/messages', config('services.whatsapp.phone_number_id')), [
                'messaging_product' => 'whatsapp',
                'to' => preg_replace('/\D+/', '', $to),
                'type' => 'text',
                'text' => ['body' => $notification->toWhatsApp($notifiable)],
            ]);

        if ($response->failed()) {
            Log::warning('whatsapp.send_failed', ['status' => $response->status()]);
        }
    }
}
