<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class UserResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'phone' => $this->phone,
            'role' => $this->role->value,
            'is_staff' => $this->isStaff(),
            'permissions' => $this->permissionList(),
            'locale' => $this->locale,
            'email_verified' => $this->email_verified_at !== null,
            'marketing_opt_in' => $this->marketing_opt_in,
            'notification_preferences' => array_merge(['email' => true, 'push' => true, 'whatsapp' => true], $this->notification_preferences ?? []),
        ];
    }
}
