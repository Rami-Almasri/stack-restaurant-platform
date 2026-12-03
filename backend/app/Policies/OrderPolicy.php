<?php

namespace App\Policies;

use App\Models\Order;
use App\Models\User;

class OrderPolicy
{
    public function view(User $user, Order $order): bool
    {
        if ($order->user_id === $user->id) {
            return true;
        }
        if ($user->hasPermission('orders.view')) {
            return true;
        }

        // Drivers only see orders assigned to them.
        return $user->hasPermission('delivery.view') && $order->driver_id === $user->id;
    }

    public function manage(User $user, Order $order): bool
    {
        return $user->hasPermission('orders.manage');
    }
}
