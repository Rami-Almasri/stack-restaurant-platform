<?php

namespace App\Enums;

enum InventoryReason: string
{
    case Order = 'order';
    case Cancellation = 'cancellation';
    case Restock = 'restock';
    case Adjustment = 'adjustment';
    case Waste = 'waste';
}
