<?php

namespace App\Enums;

enum OrderStatus: string
{
    case Pending = 'pending';
    case Confirmed = 'confirmed';
    case Preparing = 'preparing';
    case Ready = 'ready';
    case OutForDelivery = 'out_for_delivery';
    case Delivered = 'delivered';   // also "completed" for pickup / dine-in
    case Cancelled = 'cancelled';
    case Rejected = 'rejected';
    case Refunded = 'refunded';

    /**
     * Allowed state machine transitions. Anything else is rejected by OrderStatusService.
     *
     * @return list<self>
     */
    public function transitions(): array
    {
        return match ($this) {
            self::Pending => [self::Confirmed, self::Rejected, self::Cancelled],
            self::Confirmed => [self::Preparing, self::Cancelled],
            self::Preparing => [self::Ready, self::Cancelled],
            self::Ready => [self::OutForDelivery, self::Delivered, self::Cancelled],
            self::OutForDelivery => [self::Delivered],
            self::Delivered => [self::Refunded],
            self::Cancelled, self::Rejected => [self::Refunded],
            self::Refunded => [],
        };
    }

    public function canTransitionTo(self $to): bool
    {
        return in_array($to, $this->transitions(), true);
    }

    public function isActive(): bool
    {
        return in_array($this, [self::Pending, self::Confirmed, self::Preparing, self::Ready, self::OutForDelivery], true);
    }

    /** Statuses that release reserved stock / coupon usage. */
    public function isVoid(): bool
    {
        return in_array($this, [self::Cancelled, self::Rejected], true);
    }

    /** Column that records when the order entered this status. */
    public function timestampColumn(): ?string
    {
        return match ($this) {
            self::Confirmed => 'confirmed_at',
            self::Preparing => 'preparing_at',
            self::Ready => 'ready_at',
            self::OutForDelivery => 'dispatched_at',
            self::Delivered => 'completed_at',
            self::Cancelled, self::Rejected => 'cancelled_at',
            default => null,
        };
    }
}
