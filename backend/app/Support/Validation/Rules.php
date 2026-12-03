<?php

namespace App\Support\Validation;

/** Shared validation rule sets for admin payloads. */
final class Rules
{
    /** Translatable field {en, ar}. English is the required fallback. */
    public static function translatable(string $field, bool $required = true, int $max = 255): array
    {
        return [
            $field => [$required ? 'required' : 'nullable', 'array'],
            "$field.en" => [$required ? 'required_with:'.$field : 'nullable', 'nullable', 'string', 'max:'.$max],
            "$field.ar" => ['nullable', 'string', 'max:'.$max],
        ];
    }

    public const SHAPES = [
        'bun', 'bread', 'bun_top', 'bun_bottom', 'bread_slice', 'patty', 'chicken_fillet', 'crispy_chicken', 'cheese_slice', 'melted_cheese',
        'lettuce', 'tomato', 'onion', 'pickles', 'sauce', 'bacon', 'avocado', 'jalapeno', 'mushroom', 'egg',
        'tortilla', 'pizza_base', 'topping_scatter', 'bowl_leaf', 'liquid', 'ice', 'cream', 'fries', 'generic',
    ];

    public const ANIMATIONS = ['drop', 'slide', 'pop', 'bounce', 'fade', 'rotate', 'scale', 'float', 'shake', 'flip', 'spring'];

    /** Structured visual + animation configuration – no free-form code is ever accepted. */
    public static function visual(string $prefix = 'visual'): array
    {
        return [
            $prefix => ['nullable', 'array'],
            "$prefix.shape" => ['required_with:'.$prefix, 'in:'.implode(',', self::SHAPES)],
            "$prefix.color" => ['nullable', 'regex:/^#[0-9a-fA-F]{6}$/'],
            "$prefix.accent" => ['nullable', 'regex:/^#[0-9a-fA-F]{6}$/'],
            "$prefix.height" => ['nullable', 'numeric', 'between:2,80'],
            "$prefix.width" => ['nullable', 'numeric', 'between:40,120'],   // % of base width
            "$prefix.scale" => ['nullable', 'numeric', 'between:0.5,1.5'],
            "$prefix.rotation" => ['nullable', 'numeric', 'between:-30,30'],
            "$prefix.offset_x" => ['nullable', 'numeric', 'between:-40,40'],
            "$prefix.offset_y" => ['nullable', 'numeric', 'between:-40,40'],
            "$prefix.overlap" => ['nullable', 'numeric', 'between:0,30'],     // px it tucks under the layer above
            "$prefix.shadow" => ['nullable', 'numeric', 'between:0,1'],
            "$prefix.tilt" => ['nullable', 'numeric', 'between:-15,15'],
            "$prefix.visible" => ['nullable', 'boolean'],
            "$prefix.pattern" => ['nullable', 'in:none,seeds,grill,dots'],
        ];
    }

    public static function animation(string $prefix = 'animation'): array
    {
        return [
            $prefix => ['nullable', 'array'],
            "$prefix.preset" => ['required_with:'.$prefix, 'in:'.implode(',', self::ANIMATIONS)],
            "$prefix.duration" => ['nullable', 'numeric', 'between:0.1,2'],
            "$prefix.delay" => ['nullable', 'numeric', 'between:0,1'],
            "$prefix.intensity" => ['nullable', 'numeric', 'between:0,2'],
        ];
    }

    /** Uploaded paths must come from our own upload endpoint (or bundled demo assets). */
    public static function imagePath(string $field): array
    {
        return [$field => ['nullable', 'string', 'max:255', 'regex:/^((products|ingredients|categories|branding)\/[a-z0-9]+\.webp|\/demo\/[a-z0-9\-\/]+\.(webp|svg|png|jpg))$/']];
    }
}
