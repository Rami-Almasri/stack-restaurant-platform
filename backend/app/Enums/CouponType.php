<?php

namespace App\Enums;

enum CouponType: string
{
    case Percent = 'percent';
    case Fixed = 'fixed';
    case FreeDelivery = 'free_delivery';
    case FreeIngredient = 'free_ingredient';
    case BuyXGetY = 'bxgy';
}
