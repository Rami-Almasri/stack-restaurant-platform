import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { springs } from '@/animations/presets';
import { Badge, Button, cn, ConfirmDialog, Drawer, Icon, Input, Price, QuantityStepper, Tabs, Textarea } from '@/components/ui';
import { FoodStack, toVisualLayers } from '@/food/FoodStack';
import { useT } from '@/i18n';
import type { TranslationKey } from '@/i18n';
import { track } from '@/lib/analytics';
import { formatDelta } from '@/lib/money';
import type { BuilderGroup, BuilderProduct, Configuration } from '@/types/api';
import { STEP_ORDER, marginalPrice, randomConfiguration, resolve, setQuantity, toQuantities, type Messages, type Resolved } from '@/builder/engine';
import { LayerList } from './LayerList';
import { OptionCard } from './OptionCard';

export interface FoodBuilderProps {
  product: BuilderProduct;
  configuration: Configuration;
  onChange: (config: Configuration) => void;
  currency: string;
  allergenNames: Record<string, string>;
  /** Visual node ref target for the fly-to-cart animation. */
  visualRef?: React.Ref<HTMLDivElement>;
  serverIssues?: { message: string; option_id?: number | null }[];
}

export function useEngineMessages(): Messages {
  const t = useT();
  return useMemo<Messages>(() => ({
    optionRequired: (o) => t('builder.fixedLayer') + `: ${o}`,
    quantityTooHigh: (o, m) => `${o}: ${t('builder.chooseUpTo', { n: m })}`,
    ingredientUnavailable: (i) => `${i} — ${t('builder.unavailable')}`,
    groupChooseOne: (g) => `${g}: ${t('builder.chooseOne')}`,
    groupMin: (g, m) => `${g}: ${t('builder.chooseAtLeast', { n: m })}`,
    groupMax: (g, m) => `${g}: ${t('builder.chooseUpTo', { n: m })}`,
    ruleExcludes: (a, b) => `${a} ≠ ${b}`,
    ruleRequires: (a, b) => `${a} → ${b}`,
    layerOrderInvalid: () => t('builder.fixedLayer'),
    optionUnknown: () => t('common.somethingWrong'),
  }), [t]);
}

function orderedGroups(product: BuilderProduct): BuilderGroup[] {
  return [...product.groups].sort((a, b) => STEP_ORDER.indexOf(a.step as (typeof STEP_ORDER)[number]) - STEP_ORDER.indexOf(b.step as (typeof STEP_ORDER)[number]));
}

/**
 * Reusable Food Builder: <FoodBuilder product configuration onChange />.
 * Pure UI over the client engine; the parent owns persistence and add-to-cart.
 */
export function FoodBuilder({ product, configuration, onChange, currency, allergenNames, visualRef, serverIssues = [] }: FoodBuilderProps) {
  const t = useT();
  const messages = useEngineMessages();
  const groups = useMemo(() => orderedGroups(product), [product]);
  const resolved = useMemo(() => resolve(product, configuration, 1, messages), [product, configuration, messages]);
  const [step, setStep] = useState(0);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ optionId: number; key: number; text: string; positive: boolean } | null>(null);
  const [assembleKey, setAssembleKey] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const q = toQuantities(configuration);
  const reviewIndex = groups.length;
  const isCombo = product.type === 'combo';

  useEffect(() => { track('builder_opened', { product_id: product.id }); }, [product.id]);

  const flash = useCallback((optionId: number, text: string, positive: boolean) => {
    setHighlight(optionId);
    setFeedback({ optionId, key: Date.now(), text, positive });
    window.setTimeout(() => setHighlight((h) => (h === optionId ? null : h)), 900);
    window.setTimeout(() => setFeedback((f) => (f?.optionId === optionId ? null : f)), 1100);
  }, []);

  const change = (optionId: number, qty: number) => {
    const before = q[optionId] ?? 0;
    const next = setQuantity(product, configuration, optionId, qty);
    const priceDelta = resolve(product, next, 1, messages).optionsPrice - resolved.optionsPrice;
    const opt = product.groups.flatMap((g) => g.options).find((o) => o.id === optionId)!;
    const kcal = (qty - before) * opt.calories;
    const parts = [formatDelta(priceDelta, currency), kcal ? `${kcal > 0 ? '+' : '−'}${Math.abs(kcal)} kcal` : ''].filter(Boolean);
    if (parts.length) flash(optionId, parts.join(' · '), qty > before);
    else if (qty > before) setHighlight(optionId);
    track(before === 0 ? 'ingredient_added' : qty === 0 ? 'ingredient_removed' : 'ingredient_quantity_changed', { product_id: product.id, option_id: optionId, from: before, to: qty });
    onChange(next);
  };

  const applyPreset = (config: Configuration, name: string) => {
    onChange(config);
    setAssembleKey((k) => k + 1);
    track('preset_applied', { product_id: product.id, preset: name });
  };

  const surprise = () => {
    onChange(randomConfiguration(product));
    setAssembleKey((k) => k + 1);
    track('surprise_me', { product_id: product.id });
  };

  const group = groups[step];
  const issuesByOption = new Set(resolved.issues.map((i) => i.option_id).filter(Boolean));
  const visibleOptions = group?.options.filter((o) => !query || o.name.toLowerCase().includes(query.toLowerCase())) ?? [];
  const ingredientCount = resolved.layers.reduce((s, l) => s + l.quantity, 0);
  const fixedIds = useMemo(() => new Set(product.groups.flatMap((g) => g.options).filter((o) => !o.is_reorderable).map((o) => o.id)), [product]);
  const groupDone = (g: BuilderGroup) => g.options.some((o) => (q[o.id] ?? 0) > 0) || !g.required;
  const allIssues = [...resolved.issues, ...serverIssues.filter((s) => !resolved.issues.some((i) => i.message === s.message))];

  const stepLabel = (g: BuilderGroup) => {
    const key = `builder.steps.${g.step}` as TranslationKey;
    const label = t(key);
    return label === key ? g.name : label;
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(360px,440px)] lg:gap-10">
      {/* ── Visual ── */}
      <section aria-label={t('builder.yourCreation')} className="lg:sticky lg:top-20 lg:self-start">
        <div className="relative overflow-hidden rounded-[2rem] bg-[radial-gradient(ellipse_at_50%_30%,color-mix(in_oklab,var(--brand)_14%,var(--surface))_0%,var(--surface-2)_70%)] px-2 pb-4 pt-6">
          <div ref={visualRef}>
            {isCombo ? <ComboVisual resolved={resolved} assembleKey={assembleKey} /> : (
              <FoodStack layers={toVisualLayers(resolved.layers)} layout={product.layout} size="lg" interactive autoRotate={false}
                assemble={assembleKey > 0} assembleKey={assembleKey} highlight={highlight} label={`${product.name}: ${resolved.layers.map((l) => l.name).join(', ')}`} />
            )}
          </div>
          <BuildTimeline groups={groups} stepLabel={stepLabel} done={groupDone} active={step} onJump={setStep} />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          {product.presets.filter((p) => p.is_chef_pick).map((p) => (
            <Button key={p.id} size="sm" variant="outline" icon="chef" onClick={() => applyPreset(p.configuration, p.name)} title={p.description ?? undefined}>{p.name}</Button>
          ))}
          {!isCombo && <Button size="sm" variant="outline" icon="sparkles" onClick={surprise}>{t('builder.surprise')}</Button>}
          {!isCombo && resolved.layers.length > 1 && <Button size="sm" variant="ghost" icon="layers" onClick={() => setLayersOpen(true)}>{t('builder.layers')}</Button>}
          <Button size="sm" variant="ghost" icon="rotateCcw" onClick={() => setConfirmReset(true)}>{t('builder.startOver')}</Button>
        </div>
        {!isCombo && ingredientCount > 0 && <p className="mt-2 text-center text-sm text-muted">{t('builder.ingredientCount', { n: ingredientCount })}</p>}
      </section>

      {/* ── Controls ── */}
      <section aria-label={t('builder.title', { name: product.name })} className="min-w-0">
        {isCombo ? (
          <ComboControls product={product} configuration={configuration} resolved={resolved} onChange={onChange} currency={currency} allergenNames={allergenNames} />
        ) : (
          <>
            <Tabs value={String(step)} onChange={(v) => { setStep(Number(v)); setQuery(''); }}
              items={[...groups.map((g, i) => ({ value: String(i), label: <span className="flex items-center gap-1">{groupDone(g) && i !== step && <Icon name="check" size={13} className="text-success" />}{stepLabel(g)}</span> })), { value: String(reviewIndex), label: t('builder.steps.review') }]} />
            <AnimatePresence mode="wait">
              <motion.div key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.18 }} className="mt-4">
                {group ? (
                  <>
                    <div className="mb-3 flex items-end justify-between gap-3">
                      <div>
                        <h2 className="text-xl font-black">{group.name}</h2>
                        <p className="text-sm text-muted">
                          {group.selection === 'single' ? t('builder.chooseOne') : group.max_select ? t('builder.chooseUpTo', { n: group.max_select }) : t('common.optional')}
                          {group.free_selections > 0 && <> · <span className="font-semibold text-success">{t('builder.freeExtra', { n: group.free_selections })}</span></>}
                        </p>
                      </div>
                      {group.required && <Badge tone="brand">{t('common.required')}</Badge>}
                    </div>
                    {group.options.length > 6 && (
                      <div className="mb-3"><Input placeholder={t('builder.searchIngredients')} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t('builder.searchIngredients')} /></div>
                    )}
                    <div role={group.selection === 'single' ? 'radiogroup' : 'group'} aria-label={group.name} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                      {visibleOptions.map((o) => (
                        <OptionCard key={o.id} option={o} group={group} quantity={q[o.id] ?? 0} currency={currency} allergenNames={allergenNames}
                          delta={marginalPrice(product, configuration, o.id)} hasIssue={issuesByOption.has(o.id)} onChange={(qty) => change(o.id, qty)}
                          feedback={feedback?.optionId === o.id ? feedback : null} />
                      ))}
                    </div>
                  </>
                ) : (
                  <Summary product={product} resolved={resolved} allergenNames={allergenNames} />
                )}
              </motion.div>
            </AnimatePresence>
            <div className="mt-4 flex justify-between">
              <Button variant="ghost" icon="chevronLeft" className="rtl:[&>svg]:rotate-180" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>{t('builder.previous')}</Button>
              {step < reviewIndex && <Button variant="outline" onClick={() => setStep((s) => s + 1)}>{step === reviewIndex - 1 ? t('builder.review') : t('builder.next')} <Icon name="chevronRight" size={16} className="rtl:rotate-180" /></Button>}
            </div>
          </>
        )}

        <AnimatePresence>
          {allIssues.length > 0 && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} role="alert"
              className="mt-4 overflow-hidden rounded-2xl border border-danger/40 bg-[color-mix(in_oklab,var(--danger)_8%,var(--surface))] p-3 text-sm text-danger">
              <p className="font-bold">{t('builder.issuesTitle')}</p>
              <ul className="mt-1 list-inside list-disc">{allIssues.map((i, k) => <li key={k}>{i.message}</li>)}</ul>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      <ConfirmDialog open={confirmReset} onClose={() => setConfirmReset(false)} title={t('builder.startOver')} message={t('builder.startOverConfirm')} confirmLabel={t('builder.startOver')}
        onConfirm={() => { onChange(product.default_configuration); setStep(0); setAssembleKey((k) => k + 1); }} />
      <Drawer open={layersOpen} onClose={() => setLayersOpen(false)} title={t('builder.layers')}>
        <LayerList layers={resolved.layers} fixedIds={fixedIds} onReorder={(order) => { onChange({ ...configuration, layers: order }); track('ingredient_reordered', { product_id: product.id }); }} />
      </Drawer>
    </div>
  );
}

/** Subtle "build timeline": Base → Protein → … → Final, filling as steps are completed. */
function BuildTimeline({ groups, stepLabel, done, active, onJump }: { groups: BuilderGroup[]; stepLabel: (g: BuilderGroup) => string; done: (g: BuilderGroup) => boolean; active: number; onJump: (i: number) => void }) {
  return (
    <ol className="mx-auto mt-3 flex max-w-md items-center justify-center gap-1 overflow-x-auto px-2 scrollbar-none" aria-label="Build progress">
      {groups.map((g, i) => (
        <li key={g.id} className="flex items-center gap-1">
          <button onClick={() => onJump(i)} className={cn('flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-semibold transition',
            i === active ? 'bg-ink text-bg' : done(g) ? 'text-ink' : 'text-muted')} aria-current={i === active ? 'step' : undefined}>
            <motion.span layout className={cn('size-1.5 rounded-full', done(g) ? 'bg-brand' : 'bg-line')} transition={springs.snappy} />
            {stepLabel(g)}
          </button>
          {i < groups.length - 1 && <span className="h-px w-3 bg-line" aria-hidden="true" />}
        </li>
      ))}
    </ol>
  );
}

function Summary({ product, resolved, allergenNames }: { product: BuilderProduct; resolved: Resolved; allergenNames: Record<string, string> }) {
  const t = useT();
  const byStep = orderedGroups(product).map((g) => ({ g, lines: resolved.lines.filter((l) => l.group.id === g.id && l.quantity > 0) })).filter((x) => x.lines.length);
  const n = resolved.nutrition;
  return (
    <div className="space-y-4">
      <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={springs.bouncy}
        className="flex items-center gap-3 rounded-2xl bg-ink p-4 text-bg">
        <span className="grid size-10 place-items-center rounded-full bg-brand"><Icon name="check" /></span>
        <div><p className="font-black">{resolved.issues.length ? t('builder.yourCreation') : t('builder.ready')}</p><p className="text-sm opacity-75">{product.name}</p></div>
      </motion.div>
      <dl className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {byStep.map(({ g, lines }) => (
          <div key={g.id} className="flex justify-between gap-4 px-4 py-2.5 text-sm">
            <dt className="text-muted">{g.name}</dt>
            <dd className="text-end font-medium">{lines.map((l) => `${l.option.name}${l.quantity > 1 ? ` ×${l.quantity}` : ''}`).join(', ')}</dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-4 gap-2 text-center">
        {[['common.kcal', n.calories, ''], ['product.protein', n.protein_g, 'g'], ['product.carbs', n.carbs_g, 'g'], ['product.fat', n.fat_g, 'g']].map(([k, v, u]) => (
          <div key={k as string} className="rounded-2xl bg-surface-2 p-2">
            <div className="text-lg font-black tabular">{v as number}{u}</div>
            <div className="text-[11px] text-muted">{k === 'common.kcal' ? 'kcal' : t(k as TranslationKey)}</div>
          </div>
        ))}
      </div>
      {resolved.allergens.length > 0 && (
        <div className="rounded-2xl border border-warning/40 p-3 text-sm">
          <p className="font-semibold"><Icon name="alert" size={16} className="me-1 inline text-warning" />{t('product.allergens')}: {resolved.allergens.map((a) => allergenNames[a] ?? a).join(', ')}</p>
          <p className="mt-1 text-xs text-muted">{t('product.allergenNote')}</p>
        </div>
      )}
    </div>
  );
}

// ── Combos (meals) ─────────────────────────────────────────────────────────────────────

function ComboVisual({ resolved, assembleKey }: { resolved: Resolved; assembleKey: number }) {
  return (
    <div className="grid grid-cols-3 items-end gap-1">
      {resolved.slots.map((s, i) => (
        <FoodStack key={s.slotId} layers={toVisualLayers(s.resolved.layers)} layout={i === 0 ? 'stack' : s.resolved.layers[0]?.visual.shape === 'liquid' ? 'cup' : 'plate'} size={i === 0 ? 'md' : 'sm'} assemble={assembleKey > 0} assembleKey={assembleKey} />
      ))}
    </div>
  );
}

function ComboControls({ product, configuration, resolved, onChange, currency, allergenNames }: { product: BuilderProduct; configuration: Configuration; resolved: Resolved; onChange: (c: Configuration) => void; currency: string; allergenNames: Record<string, string> }) {
  const t = useT();
  const [editing, setEditing] = useState<number | null>(null);
  const slotsCfg = resolved.configuration.slots ?? [];
  const setSlot = (slotId: number, productId: number, config: Configuration | null) => {
    const choice = product.slots.find((s) => s.id === slotId)!.choices.find((c) => c.product_id === productId)!;
    const next = slotsCfg.map((s) => (s.slot_id === slotId ? { slot_id: slotId, product_id: productId, configuration: config ?? choice.product.default_configuration } : s));
    onChange({ ...configuration, slots: next });
  };
  const editingSlot = product.slots.find((s) => s.id === editing);
  const editingCfg = slotsCfg.find((s) => s.slot_id === editing);
  const editingProduct = editingSlot?.choices.find((c) => c.product_id === editingCfg?.product_id)?.product;

  return (
    <div className="space-y-6">
      {product.slots.map((slot) => {
        const current = slotsCfg.find((s) => s.slot_id === slot.id);
        return (
          <div key={slot.id}>
            <h2 className="mb-2 text-lg font-black">{slot.name}</h2>
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={slot.name}>
              {slot.choices.map((c) => {
                const selected = current?.product_id === c.product_id;
                return (
                  <button key={c.product_id} role="radio" aria-checked={selected} onClick={() => setSlot(slot.id, c.product_id, null)}
                    className={cn('flex items-center justify-between rounded-2xl border p-3 text-start transition', selected ? 'border-brand bg-[color-mix(in_oklab,var(--brand)_7%,var(--surface))]' : 'border-line bg-surface')}>
                    <span className="font-semibold">{c.product.name}</span>
                    <span className="text-sm text-muted">{c.extra_price ? formatDelta(c.extra_price, currency) : t('builder.included')}</span>
                  </button>
                );
              })}
            </div>
            {current && slot.choices.find((c) => c.product_id === current.product_id)?.product.is_customizable && (
              <Button size="sm" variant="ghost" icon="edit" className="mt-1" onClick={() => setEditing(slot.id)}>{t('builder.combineSlot', { slot: slot.name })}</Button>
            )}
          </div>
        );
      })}
      <Drawer open={editing !== null && !!editingProduct} onClose={() => setEditing(null)} title={editingProduct?.name ?? ''}>
        {editingProduct && editingCfg && (
          <FoodBuilder product={editingProduct} configuration={editingCfg.configuration} currency={currency} allergenNames={allergenNames}
            onChange={(c) => setSlot(editing!, editingProduct.id, c)} />
        )}
      </Drawer>
    </div>
  );
}

/** Sticky bottom bar: live price + calories + quantity + primary action. */
export function BuilderBar({ price, calories, quantity, onQuantity, actionLabel, onAction, busy, disabled, extra }: { price: number; calories: number; quantity: number; onQuantity: (q: number) => void; actionLabel: string; onAction: () => void; busy: boolean; disabled: boolean; extra?: React.ReactNode }) {
  const t = useT();
  const prev = useRef(calories);
  useEffect(() => { prev.current = calories; }, [calories]);
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur safe-bottom no-print">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 pt-3 md:px-6">
        <div className="min-w-0">
          <Price value={price * quantity} className="block text-2xl font-black leading-none" />
          <span className="text-xs text-muted tabular">{t('common.kcal', { n: calories })}</span>
        </div>
        {extra}
        <div className="ms-auto flex items-center gap-2">
          <QuantityStepper label={t('common.quantity')} value={quantity} min={1} max={20} onChange={onQuantity} />
          <Button size="lg" onClick={onAction} loading={busy} disabled={disabled} icon="cart" className="min-w-36">{actionLabel}</Button>
        </div>
      </div>
    </div>
  );
}

export { Textarea };
