<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Add/update a cart line. Note what is NOT accepted: price, totals, names. The server derives
 * all of those from product_id + configuration.
 */
class CartItemRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $creating = $this->isMethod('post');

        return [
            'product_id' => [$creating ? 'required' : 'prohibited', 'integer'],
            'quantity' => [$creating ? 'required' : 'sometimes', 'integer', 'min:1', 'max:20'],
            'configuration' => ['sometimes', 'nullable', 'array'],
            'configuration.options' => ['sometimes', 'array', 'max:100'],
            'configuration.options.*.id' => ['required', 'integer'],
            'configuration.options.*.qty' => ['required', 'integer', 'min:0', 'max:20'],
            'configuration.layers' => ['sometimes', 'nullable', 'array', 'max:100'],
            'configuration.layers.*' => ['integer'],
            'configuration.slots' => ['sometimes', 'array', 'max:10'],
            'configuration.slots.*.slot_id' => ['required', 'integer'],
            'configuration.slots.*.product_id' => ['required', 'integer'],
            'configuration.slots.*.configuration' => ['nullable', 'array'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:300'],
            'saved_for_later' => ['sometimes', 'boolean'],
        ];
    }

    /** Strip markup from free text (stored raw text is also escaped on output by React). */
    protected function prepareForValidation(): void
    {
        if (is_string($this->notes)) {
            $this->merge(['notes' => trim(strip_tags($this->notes))]);
        }
    }
}
