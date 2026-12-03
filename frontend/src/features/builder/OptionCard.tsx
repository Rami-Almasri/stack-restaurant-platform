import { AnimatePresence, motion } from 'motion/react';
import { springs } from '@/animations/presets';
import { Badge, cn, Icon, QuantityStepper } from '@/components/ui';
import { useT } from '@/i18n';
import { formatDelta } from '@/lib/money';
import type { BuilderGroup, BuilderOption } from '@/types/api';

export interface OptionCardProps {
  option: BuilderOption;
  group: BuilderGroup;
  quantity: number;
  delta: number;        // marginal price of +1
  currency: string;
  allergenNames: Record<string, string>;
  hasIssue: boolean;
  onChange: (qty: number) => void;
  feedback?: { key: number; text: string; positive: boolean } | null;
}

/** One selectable ingredient. Keyboard: Enter/Space toggles; steppers for quantities. */
export function OptionCard({ option, group, quantity, delta, currency, allergenNames, hasIssue, onChange, feedback }: OptionCardProps) {
  const t = useT();
  const single = group.selection === 'single';
  const selected = quantity > 0;
  const locked = !option.is_removable && selected;
  const disabled = !option.available && !selected;
  const toggle = () => {
    if (disabled || locked) return;
    if (single) onChange(selected ? (group.required ? 1 : 0) : 1);
    else onChange(selected ? 0 : Math.max(1, option.min_quantity));
  };
  const swatch = option.visual?.color ?? '#ddd';
  const extraLabel = option.is_default && selected && quantity <= option.default_quantity ? t('builder.included') : formatDelta(delta, currency);

  return (
    <div className={cn('relative flex items-center gap-3 rounded-2xl border p-3 transition-colors',
      selected ? 'border-brand bg-[color-mix(in_oklab,var(--brand)_7%,var(--surface))]' : 'border-line bg-surface hover:border-ink/25',
      disabled && 'opacity-55', hasIssue && 'border-danger')}>
      <button type="button" onClick={toggle} disabled={disabled} role={single ? 'radio' : 'checkbox'} aria-checked={selected}
        aria-label={`${option.name}${extraLabel ? `, ${extraLabel}` : ''}${option.calories ? `, ${t('common.kcal', { n: option.calories })}` : ''}${disabled ? `, ${t('builder.unavailable')}` : ''}`}
        className="flex min-w-0 flex-1 items-center gap-3 text-start">
        <span className="relative grid size-11 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in oklab, ${swatch} 28%, var(--surface-2))` }}>
          <span className="size-6 rounded-full shadow-inner" style={{ background: swatch, boxShadow: `inset 0 -3px 0 ${option.visual?.accent ?? 'rgba(0,0,0,.15)'}` }} />
          <AnimatePresence>
            {selected && (
              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={springs.bouncy}
                className="absolute -end-1 -top-1 grid size-5 place-items-center rounded-full bg-brand text-white"><Icon name="check" size={12} /></motion.span>
            )}
          </AnimatePresence>
        </span>
        <span className="min-w-0">
          <span className="block truncate font-semibold">{option.name}</span>
          <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
            {extraLabel && <span className={cn(extraLabel === t('builder.included') ? 'text-success' : 'font-semibold text-ink/80')}>{extraLabel}</span>}
            {option.calories > 0 && <span>{t('common.kcal', { n: option.calories })}</span>}
            {disabled && <span className="font-semibold text-danger">{t('builder.unavailable')}</span>}
            {option.low_stock && !disabled && <span className="text-warning">{t('badge.lowStock')}</span>}
            {locked && <span>{t('builder.fixedLayer')}</span>}
          </span>
          {option.allergens.length > 0 && (
            <span className="mt-1 flex flex-wrap gap-1">{option.allergens.map((a) => <Badge key={a} className="px-1.5 py-0 text-[10px]">{allergenNames[a] ?? a}</Badge>)}</span>
          )}
        </span>
      </button>
      {!single && selected && option.max_quantity > 1 && (
        <QuantityStepper size="sm" label={option.name} value={quantity} min={locked ? Math.max(1, option.min_quantity) : 0} max={option.max_quantity} onChange={onChange} disabled={!option.available && quantity >= 1 && false} />
      )}
      <AnimatePresence>
        {feedback && (
          <motion.span key={feedback.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: -22 }} exit={{ opacity: 0, y: -34 }} transition={{ duration: 0.5 }}
            className={cn('pointer-events-none absolute end-3 top-0 rounded-full px-2 py-0.5 text-xs font-bold shadow', feedback.positive ? 'bg-ink text-bg' : 'bg-surface-2 text-muted')}>
            {feedback.text}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}
