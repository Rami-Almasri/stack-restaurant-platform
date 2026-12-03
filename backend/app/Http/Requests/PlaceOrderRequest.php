<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Checkout payload. There is deliberately no price/total/discount field: anything like that a
 * client sends is ignored, because only validated keys reach OrderService.
 */
class PlaceOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'type' => ['required', 'in:delivery,pickup,dine_in'],
            'payment_method' => ['required', 'string', 'max:20'],
            'customer_name' => ['required', 'string', 'max:120'],
            'customer_phone' => ['required', 'string', 'max:32', 'regex:/^[0-9+\-\s()]{6,32}$/'],
            'customer_email' => [$this->user() ? 'nullable' : 'required', 'email', 'max:190'],
            'address_id' => ['nullable', 'integer'],
            'address' => ['nullable', 'array'],
            'address.recipient_name' => ['required_with:address', 'string', 'max:120'],
            'address.phone' => ['required_with:address', 'string', 'max:32'],
            'address.line1' => ['required_with:address', 'string', 'max:255'],
            'address.building' => ['nullable', 'string', 'max:64'],
            'address.floor' => ['nullable', 'string', 'max:16'],
            'address.apartment' => ['nullable', 'string', 'max:32'],
            'address.city' => ['nullable', 'string', 'max:96'],
            'address.notes' => ['nullable', 'string', 'max:500'],
            'address.delivery_instructions' => ['nullable', 'string', 'max:500'],
            'address.latitude' => ['nullable', 'numeric', 'between:-90,90'],
            'address.longitude' => ['nullable', 'numeric', 'between:-180,180'],
            'delivery_zone_id' => ['nullable', 'integer'],
            'table_token' => ['nullable', 'string', 'max:40'],
            'scheduled_for' => ['nullable', 'date'],
            'coupon_code' => ['nullable', 'string', 'max:40'],
            'notes' => ['nullable', 'string', 'max:500'],
        ];
    }

    protected function prepareForValidation(): void
    {
        $clean = fn ($v) => is_string($v) ? trim(strip_tags($v)) : $v;
        $this->merge([
            'customer_name' => $clean($this->customer_name),
            'notes' => $clean($this->notes),
            'address' => is_array($this->address) ? array_map($clean, $this->address) : $this->address,
        ]);
    }
}
