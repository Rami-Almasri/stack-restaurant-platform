<?php

namespace App\Enums;

enum Role: string
{
    case Customer = 'customer';
    case Admin = 'admin';
    case Manager = 'manager';
    case Kitchen = 'kitchen';
    case Driver = 'driver';

    public function isStaff(): bool
    {
        return $this !== self::Customer;
    }

    /** @return list<string> */
    public function permissions(): array
    {
        return config('permissions.roles.'.$this->value, []);
    }
}
