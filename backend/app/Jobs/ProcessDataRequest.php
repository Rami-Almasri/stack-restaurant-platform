<?php

namespace App\Jobs;

use App\Models\DataRequest;
use App\Models\Order;
use App\Models\User;
use App\Notifications\DataExportReady;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * GDPR-style data requests.
 *  export – JSON bundle of everything we hold about the customer, stored on the private disk and
 *           delivered through a time-limited signed link.
 *  delete – personal data is erased/anonymised. Orders are kept (accounting/tax obligations) but
 *           stripped of PII, so revenue analytics stay correct.
 */
class ProcessDataRequest implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(public DataRequest $dataRequest) {}

    public function handle(): void
    {
        $user = User::withTrashed()->find($this->dataRequest->user_id);
        if (! $user) {
            $this->dataRequest->update(['status' => 'failed', 'processed_at' => now()]);

            return;
        }

        $this->dataRequest->type === 'export' ? $this->export($user) : $this->erase($user);
    }

    private function export(User $user): void
    {
        $bundle = [
            'generated_at' => now()->toIso8601String(),
            'profile' => $user->only(['name', 'email', 'phone', 'locale', 'marketing_opt_in', 'notification_preferences', 'created_at']),
            'addresses' => $user->addresses()->get()->map->toSnapshot(),
            'orders' => $user->orders()->with('items')->get()->map(fn (Order $o) => [
                'number' => $o->number, 'placed_at' => $o->placed_at, 'status' => $o->status->value, 'type' => $o->type->value,
                'total' => $o->total, 'currency' => $o->currency, 'delivery_address' => $o->delivery_address,
                'items' => $o->items->map(fn ($i) => ['name' => $i->product_name, 'quantity' => $i->quantity, 'line_total' => $i->line_total, 'options' => $i->snapshot['options'] ?? []]),
            ]),
            'saved_creations' => $user->savedBuilds()->get(['name', 'configuration', 'created_at']),
            'reviews' => $user->reviews()->get(['product_id', 'rating', 'comment', 'created_at']),
        ];

        $path = 'exports/'.$this->dataRequest->id.'-'.bin2hex(random_bytes(8)).'.json';
        Storage::disk('local')->put($path, json_encode($bundle, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        $this->dataRequest->update(['status' => 'completed', 'file_path' => $path, 'processed_at' => now()]);
        $user->notify(new DataExportReady($this->dataRequest));
    }

    private function erase(User $user): void
    {
        DB::transaction(function () use ($user) {
            Order::where('user_id', $user->id)->update([
                'customer_name' => 'Deleted customer',
                'customer_phone' => '',
                'customer_email' => null,
                'delivery_address' => null,
                'notes' => null,
                'user_id' => null,
            ]);
            $user->addresses()->delete();
            $user->savedBuilds()->delete();
            $user->favoriteProducts()->detach();
            $user->notifications()->delete();
            $user->tokens()->delete();
            $user->forceFill([
                'name' => 'Deleted user',
                'email' => 'deleted-'.$user->id.'-'.bin2hex(random_bytes(4)).'@invalid.local',
                'phone' => null,
                'password' => bin2hex(random_bytes(32)),
                'marketing_opt_in' => false,
                'notification_preferences' => null,
            ])->save();
            $user->delete();
            $this->dataRequest->update(['status' => 'completed', 'processed_at' => now(), 'email' => 'erased']);
        });
    }
}
