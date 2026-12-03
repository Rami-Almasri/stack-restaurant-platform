<?php

namespace App\Models\Concerns;

/**
 * Translatable JSON attributes stored as {"en": "...", "ar": "..."}.
 * Models declare `protected array $translatable = [...]` and cast those attributes to array.
 */
trait HasTranslations
{
    public function translate(string $attribute, ?string $locale = null): ?string
    {
        $value = $this->getAttribute($attribute);
        if (! is_array($value)) {
            return $value;
        }

        $locale ??= app()->getLocale();

        return $value[$locale]
            ?? $value[config('app.fallback_locale')]
            ?? (reset($value) ?: null);
    }

    public function isTranslatable(string $attribute): bool
    {
        return in_array($attribute, $this->translatable ?? [], true);
    }
}
