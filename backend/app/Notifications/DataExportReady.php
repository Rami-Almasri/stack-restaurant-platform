<?php

namespace App\Notifications;

use App\Models\DataRequest;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Facades\URL;

class DataExportReady extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public DataRequest $dataRequest) {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $url = URL::temporarySignedRoute('privacy.export.download', now()->addDays(3), ['dataRequest' => $this->dataRequest->id]);

        return (new MailMessage)
            ->subject('Your data export is ready')
            ->line('You asked for a copy of the personal data we hold about you. It\'s ready to download.')
            ->action('Download my data', $url)
            ->line('This link expires in 3 days.');
    }
}
