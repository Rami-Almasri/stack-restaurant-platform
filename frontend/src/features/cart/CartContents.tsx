import { AnimatePresence, motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { springs } from '@/animations/presets';
import { Badge, Button, cn, EmptyState, Icon, IconButton, Price, QuantityStepper, Skeleton } from '@/components/ui';
import { FoodStack, toVisualLayers } from '@/food/FoodStack';
import { useT } from '@/i18n';
import { ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { useCart } from '@/store/cart';
import { useCurrency } from '@/store/restaurant';
import { toast } from '@/store/toast';
import type { CartLine, Change, Quote } from '@/types/api';

export function ChangeList({ changes, className }: { changes: Change[] | { name: string; quantity: number; change: string }[]; className?: string }) {
  if (!changes.length) return null;
  return (
    <ul className={cn('flex flex-wrap gap-x-2 gap-y-0.5 text-xs', className)}>
      {changes.map((c, i) => (
        <li key={i} className={c.change === 'removed' ? 'text-muted line-through' : 'text-ink/80'}>
          {c.change === 'removed' ? c.name : `${c.change === 'chosen' ? '' : '+ '}${c.name}${c.quantity > 1 ? ` ×${c.quantity}` : ''}`}
        </li>
      ))}
    </ul>
  );
}

function Line({ line, compact, onNavigate, saved }: { line: CartLine; compact?: boolean; onNavigate?: () => void; saved?: boolean }) {
  const t = useT();
  const { update, remove, duplicate } = useCart();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast.error((e as ApiError).message); } finally { setBusy(false); }
  };
  const editHref = `/build/${line.product.slug}?item=${line.id}`;
  const hasIssues = line.issues.length > 0;

  return (
    <motion.li layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -40, transition: { duration: 0.2 } }} transition={springs.soft}
      className={cn('flex gap-3 py-4', busy && 'opacity-60')}>
      <Link to={editHref} onClick={onNavigate} className="grid w-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-surface-2 py-1" aria-label={line.product.name}>
        {line.layers.length > 0
          ? <FoodStack layers={toVisualLayers(line.layers)} layout={line.product.layout} size="xs" />
          : line.slots[0]?.layers.length ? <FoodStack layers={toVisualLayers(line.slots[0].layers)} layout="stack" size="xs" /> : <Icon name="bag" className="text-muted" />}
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <Link to={editHref} onClick={onNavigate} className="font-bold leading-tight hover:text-brand">{line.product.name}</Link>
          {line.line_total !== null && <Price value={line.line_total} className="shrink-0 font-bold" />}
        </div>
        <ChangeList changes={line.changes} className="mt-1" />
        {line.slots.map((s, i) => (
          <p key={i} className="mt-0.5 text-xs text-muted"><span className="font-semibold text-ink/70">{s.name}:</span> {s.product}{s.changes.length ? ` · ${s.changes.map((c) => (c.change === 'removed' ? `no ${c.name}` : c.name)).join(', ')}` : ''}</p>
        ))}
        {line.notes && <p className="mt-1 text-xs italic text-muted">“{line.notes}”</p>}
        {hasIssues && (
          <div className="mt-2 rounded-xl bg-[color-mix(in_oklab,var(--danger)_10%,transparent)] p-2 text-xs text-danger" role="alert">
            <p className="font-semibold">{t('cart.fixItem')}</p>
            {line.issues.map((i, k) => <p key={k}>{i.message}</p>)}
          </div>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {!saved && <QuantityStepper size="sm" label={line.product.name} value={line.quantity} min={1} max={20} onChange={(v) => run(() => update(line.id, { quantity: v }))} disabled={busy} />}
          {line.product.is_customizable && <Link to={editHref} onClick={onNavigate}><Button size="sm" variant={hasIssues ? 'primary' : 'ghost'} icon="edit">{t('cart.editItem')}</Button></Link>}
          {!compact && !saved && <Button size="sm" variant="ghost" icon="copy" onClick={() => run(() => duplicate(line.id))}>{t('cart.duplicate')}</Button>}
          {!compact && <Button size="sm" variant="ghost" onClick={() => run(() => update(line.id, { saved_for_later: !saved }))}>{saved ? t('cart.moveToCart') : t('cart.saveLater')}</Button>}
          <IconButton icon="trash" size={34} label={t('common.remove')} className="ms-auto text-muted hover:text-danger" onClick={() => run(() => remove(line.id))} />
        </div>
      </div>
    </motion.li>
  );
}

export function TotalsBlock({ quote, currency }: { quote: Quote; currency: string }) {
  const t = useT();
  const tot = quote.totals;
  const row = (label: string, value: number, negative = false) => (
    <div className="flex justify-between text-sm"><span className="text-muted">{label}</span><span className="tabular">{negative && value > 0 ? '−' : ''}{formatMoney(value, currency)}</span></div>
  );
  return (
    <div className="space-y-1.5">
      {row(t('common.subtotal'), tot.subtotal)}
      {tot.discount > 0 && row(`${t('common.discount')}${quote.coupon ? ` (${quote.coupon.code})` : ''}`, tot.discount, true)}
      {(tot.delivery_fee > 0 || tot.delivery_discount > 0 || quote.delivery_zone) && (
        <div className="flex justify-between text-sm"><span className="text-muted">{t('common.delivery')}</span>
          <span className="tabular">{tot.delivery_discount > 0 && <s className="me-1 text-muted">{formatMoney(tot.delivery_discount, currency)}</s>}{tot.delivery_fee === 0 ? t('common.free') : formatMoney(tot.delivery_fee, currency)}</span></div>
      )}
      {tot.tax > 0 && row(tot.tax_inclusive ? t('common.taxIncluded') : `${t('common.tax')} (${(tot.tax_rate_bps / 100).toFixed(tot.tax_rate_bps % 100 ? 2 : 0)}%)`, tot.tax)}
      <div className="flex justify-between border-t border-line pt-2 text-lg font-black"><span>{t('common.total')}</span><Price value={tot.total} currency={currency} /></div>
    </div>
  );
}

function CouponForm() {
  const t = useT();
  const { cart, applyCoupon, removeCoupon } = useCart();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await applyCoupon(code.trim());
      setCode('');
      toast.success(t('common.apply') + ' ✓');
    } catch (err) {
      setError((err as ApiError).message);
    } finally { setBusy(false); }
  };
  if (cart?.coupon_code) {
    return (
      <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-sm">
        <span><Icon name="tag" size={16} className="me-1 inline text-brand" /> <strong>{cart.coupon_code}</strong>{cart.quote?.coupon?.description ? ` · ${cart.quote.coupon.description}` : ''}</span>
        <button onClick={() => void removeCoupon()} className="font-semibold text-muted hover:text-danger">{t('common.remove')}</button>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-1">
      <div className="flex gap-2">
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={t('cart.coupon')} aria-label={t('cart.coupon')} className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm uppercase focus:border-brand focus:outline-none" />
        <Button size="sm" variant="outline" type="submit" loading={busy} className="h-10">{t('cart.couponApply')}</Button>
      </div>
      {error && <p className="text-xs text-danger" role="alert">{error}</p>}
      {cart?.quote?.coupon_error && <p className="text-xs text-danger">{cart.quote.coupon_error.message}</p>}
    </form>
  );
}

export function CartContents({ compact, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const t = useT();
  const navigate = useNavigate();
  const { cart, loading } = useCart();
  const currency = useCurrency();

  if (!cart && loading) return <div className="space-y-3 py-4">{[0, 1].map((i) => <Skeleton key={i} className="h-24" />)}</div>;
  if (!cart || (cart.items.length === 0 && cart.saved_for_later.length === 0)) {
    return <EmptyState icon="cart" title={t('cart.empty')} text={t('cart.emptyHint')} action={<Button icon="layers" onClick={() => { onNavigate?.(); navigate('/menu'); }}>{t('home.ctaMenu')}</Button>} />;
  }
  const quote = cart.quote;
  const shortfall = quote && !quote.meets_minimum ? quote.minimum_order - quote.totals.subtotal : 0;

  return (
    <div className="flex flex-col gap-4">
      <ul className="divide-y divide-line">
        <AnimatePresence initial={false}>{cart.items.map((l) => <Line key={l.id} line={l} compact={compact} onNavigate={onNavigate} />)}</AnimatePresence>
      </ul>
      {quote && (
        <div className="space-y-3 rounded-2xl bg-surface-2/60 p-4">
          <CouponForm />
          <TotalsBlock quote={quote} currency={currency} />
          {shortfall > 0 && <Badge tone="warning" className="w-full justify-center py-1.5">{t('cart.minimum', { amount: formatMoney(shortfall, currency) })}</Badge>}
          <Button block size="lg" disabled={cart.has_issues || shortfall > 0 || cart.items.length === 0} onClick={() => { onNavigate?.(); navigate('/checkout'); }} icon="arrowRight">{t('cart.checkout')}</Button>
          {compact && <Link to="/cart" onClick={onNavigate} className="block text-center text-sm font-semibold text-muted hover:text-ink">{t('cart.title')} →</Link>}
        </div>
      )}
      {cart.saved_for_later.length > 0 && (
        <section>
          <h3 className="mb-1 text-sm font-bold uppercase tracking-wider text-muted">{t('cart.savedForLater')}</h3>
          <ul className="divide-y divide-line opacity-90">{cart.saved_for_later.map((l) => <Line key={l.id} line={l} saved compact={compact} onNavigate={onNavigate} />)}</ul>
        </section>
      )}
    </div>
  );
}
