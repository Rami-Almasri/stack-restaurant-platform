<?php

namespace App\Services\Support;

use App\Models\AuditLog;
use Illuminate\Database\Eloquent\Model;

/**
 * Records who changed what. Call after saving with the model's dirty-tracking snapshot:
 *   $changes = AuditLogger::diff($model); $model->save(); $audit->log('updated', $model, $changes);
 */
class AuditLogger
{
    private const IGNORED = ['updated_at', 'created_at', 'password', 'remember_token'];

    public function log(string $action, ?Model $subject = null, array $changes = [], ?string $label = null): void
    {
        $request = request();
        AuditLog::create([
            'user_id' => $request?->user()?->id,
            'action' => $action,
            'auditable_type' => $subject ? class_basename($subject) : null,
            'auditable_id' => $subject?->getKey(),
            'label' => $label ?? $this->labelFor($subject),
            'changes' => $changes ?: null,
            'ip_address' => $request?->ip(),
        ]);
    }

    /** @return array<string, array{0:mixed,1:mixed}> field => [old, new] for dirty attributes */
    public static function diff(Model $model): array
    {
        $diff = [];
        foreach ($model->getDirty() as $key => $new) {
            if (in_array($key, self::IGNORED, true)) {
                continue;
            }
            $old = $model->getOriginal($key);
            $diff[$key] = [self::scalar($old), self::scalar($model->getAttribute($key))];
        }

        return $diff;
    }

    private static function scalar(mixed $v): mixed
    {
        return $v instanceof \BackedEnum ? $v->value : ($v instanceof \DateTimeInterface ? $v->format(DATE_ATOM) : $v);
    }

    private function labelFor(?Model $subject): ?string
    {
        if (! $subject) {
            return null;
        }
        if (method_exists($subject, 'translate') && $subject->getAttribute('name') !== null) {
            return (string) $subject->translate('name');
        }

        return (string) ($subject->getAttribute('name') ?? $subject->getAttribute('code') ?? $subject->getAttribute('number') ?? '#'.$subject->getKey());
    }
}
