<?php

namespace App\Models;

use App\Enums\OrderStatus;
use App\Enums\OrderType;
use App\Enums\PaymentStatus;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Order extends Model
{
    /**
     * Orders are created exclusively by OrderService, which sets every column explicitly
     * (forceFill) from server-side calculations. Nothing is mass-assignable from requests.
     */
    protected $guarded = ['*'];

    protected function casts(): array
    {
        return [
            'status' => OrderStatus::class,
            'type' => OrderType::class,
            'payment_status' => PaymentStatus::class,
            'delivery_address' => 'array',
            'pricing_breakdown' => 'array',
            'subtotal' => 'integer', 'discount_total' => 'integer', 'delivery_fee' => 'integer',
            'tax_total' => 'integer', 'total' => 'integer',
            'scheduled_for' => 'datetime', 'estimated_ready_at' => 'datetime', 'placed_at' => 'datetime',
            'confirmed_at' => 'datetime', 'preparing_at' => 'datetime', 'ready_at' => 'datetime',
            'dispatched_at' => 'datetime', 'completed_at' => 'datetime', 'cancelled_at' => 'datetime',
        ];
    }

    public function restaurant(): BelongsTo { return $this->belongsTo(Restaurant::class); }
    public function user(): BelongsTo { return $this->belongsTo(User::class); }
    public function driver(): BelongsTo { return $this->belongsTo(User::class, 'driver_id'); }
    public function coupon(): BelongsTo { return $this->belongsTo(Coupon::class); }
    public function zone(): BelongsTo { return $this->belongsTo(DeliveryZone::class, 'delivery_zone_id'); }
    public function items(): HasMany { return $this->hasMany(OrderItem::class)->orderBy('id'); }
    public function statusHistory(): HasMany { return $this->hasMany(OrderStatusHistory::class)->orderBy('id'); }
    public function payments(): HasMany { return $this->hasMany(Payment::class)->latest('id'); }

    public function getRouteKeyName(): string
    {
        return 'id';
    }
}
