<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AddressResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return $this->only([
            'id', 'label', 'recipient_name', 'phone', 'line1', 'building', 'floor', 'apartment', 'city', 'notes',
            'delivery_instructions', 'latitude', 'longitude', 'is_default',
        ]);
    }
}
