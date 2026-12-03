<?php

use App\Models\User;
use Illuminate\Support\Facades\Broadcast;

// Kitchen display + admin order board.
Broadcast::channel('kitchen.{restaurantId}', fn (User $user, int $restaurantId) => $user->hasPermission('kitchen.view') || $user->hasPermission('orders.view'));

// Driver's own assignments.
Broadcast::channel('driver.{driverId}', fn (User $user, int $driverId) => $user->id === $driverId);

// Customer in-app notifications.
Broadcast::channel('App.Models.User.{id}', fn (User $user, int $id) => $user->id === $id);
