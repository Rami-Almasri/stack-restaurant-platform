<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Notification;

/** In-app alert for staff dashboards (new order, low stock, payment failure…). */
class StaffAlertNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public string $kind, public string $title, public array $data = []) {}

    public function via(object $notifiable): array
    {
        return ['database'];
    }

    public function toArray(object $notifiable): array
    {
        return ['kind' => $this->kind, 'title' => $this->title] + $this->data;
    }
}
