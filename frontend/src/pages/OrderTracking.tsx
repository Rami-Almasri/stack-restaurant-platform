import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { springs } from '@/animations/presets';
import { Badge, Button, Card, ConfirmDialog, ErrorState, Icon, Modal, Price, Skeleton, Textarea } from '@/components/ui';
import { ChangeList } from '@/features/cart/CartContents';
import { confetti } from '@/features/builder/effects';
import { FoodStack, toVisualLayers } from '@/food/FoodStack';
import { useApi } from '@/hooks/useApi';
import { useT } from '@/i18n';
import type { TranslationKey } from '@/i18n';
import { api, ApiError, session } from '@/lib/api';
import { formatDateTime, formatMoney, formatTime } from '@/lib/money';
import { useRealtime } from '@/lib/realtime';
import { useSeo } from '@/lib/seo';
import { useAuth } from '@/store/auth';
import { useCart } from '@/store/cart';
import { useRestaurant } from '@/store/restaurant';
import { toast } from '@/store/toast';
import type { Order, OrderStatus } from '@/types/api';

const FLOW: Record<Order['type'], OrderStatus[]> = {
  delivery: ['pending', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'delivered'],
  pickup: ['pending', 'confirmed', 'preparing', 'ready', 'delivered'],
  dine_in: ['pending', 'confirmed', 'preparing', 'ready', 'delivered'],
};

export default function OrderTracking() {
  const { token } = useParams();
  const [search] = useSearchParams();
  const t = useT();
  const navigate = useNavigate();
  useSeo();
  const user = useAuth((s) => s.user);
  const tz = useRestaurant((s) => s.restaurant?.timezone);
  const loadCart = useCart((s) => s.load);
  const { data: order, error, reload, setData } = useApi((s) => api.get<Order>(`/orders/track/${token}`, undefined, s), [token]);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [reviewFor, setReviewFor] = useState<{ id: number; name: string } | null>(null);
  const celebrated = useRef(false);

  const mode = useRealtime<{ tracking: { status: OrderStatus; payment_status: Order['payment_status']; estimated_ready_at: string | null } }>(
    order ? `order.${token}` : null, 'order.status',
    (msg) => {
      setData((o) => (o ? { ...o, status: msg.tracking.status, payment_status: msg.tracking.payment_status, estimated_ready_at: msg.tracking.estimated_ready_at } : o!));
      void reload(); // refresh timeline timestamps
    },
    () => void reload(),
    order && ['delivered', 'cancelled', 'rejected', 'refunded'].includes(order.status) ? 60000 : 8000,
  );

  useEffect(() => {
    if (order && search.get('new') && !celebrated.current) {
      celebrated.current = true;
      confetti();
    }
  }, [order, search]);

  if (error) return <div className="mx-auto max-w-xl p-6"><ErrorState message={error.message} onRetry={reload} /></div>;
  if (!order) return <div className="mx-auto max-w-3xl space-y-4 p-6"><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;

  const flow = FLOW[order.type];
  const terminal = ['cancelled', 'rejected', 'refunded'].includes(order.status);
  const currentIdx = flow.indexOf(order.status);
  const at = (s: OrderStatus) => order.timeline?.find((x) => x.status === s)?.at;
  const statusLabel = (s: OrderStatus) => {
    if (s === 'ready' && order.type !== 'delivery') return t('order.statuses.ready_pickup');
    if (s === 'delivered' && order.type !== 'delivery') return t('order.statuses.completed');
    return t(`order.statuses.${s}` as TranslationKey);
  };
  const eta = order.estimated_delivery_at ?? order.estimated_ready_at;
  const canCancel = order.can_cancel && user;

  const cancel = async () => {
    try {
      setData(await api.post<Order>(`/me/orders/${order.id}/cancel`));
      toast.success(t('order.statuses.cancelled'));
    } catch (e) { toast.error((e as ApiError).message); }
  };
  const reorder = async () => {
    try {
      const r = await api.postWithMessage<{ cart_token: string; added: number; problems: { item: string; issues: { message: string }[] }[] }>(`/me/orders/${order.id}/reorder`);
      session.setCartToken(r.data.cart_token);
      await loadCart();
      if (r.data.problems.length) toast.info(r.data.problems.map((p) => `${p.item}: ${p.issues[0]?.message}`).join(' · '));
      else toast.success(r.message ?? '');
      navigate('/cart');
    } catch (e) { toast.error((e as ApiError).message); }
  };
  const pay = async () => {
    try {
      const r = await api.post<{ checkout_url: string | null }>(`/orders/track/${token}/pay`);
      if (r.checkout_url) window.location.assign(r.checkout_url);
    } catch (e) { toast.error((e as ApiError).message); }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 md:px-6">
      <header className="text-center">
        {search.get('new') && <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="text-lg font-semibold text-brand">{t('order.thanks', { name: order.customer_name.split(' ')[0] })}</motion.p>}
        <h1 className="mt-1 text-5xl font-black tabular md:text-6xl">#{order.number}</h1>
        <p className="mt-2 text-muted">{formatDateTime(order.placed_at, undefined, tz)} · {t(`checkout.${order.type}`)}{order.table_number ? ` · ${t('checkout.table', { n: order.table_number })}` : ''}</p>
        {!terminal && eta && <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-surface px-4 py-2 font-bold shadow-card"><Icon name="clock" size={18} />{t('order.eta', { time: formatTime(eta, tz) })}</p>}
        <p className="mt-2 text-xs text-muted"><span className={`me-1 inline-block size-2 rounded-full ${mode === 'live' ? 'bg-success' : 'bg-warning'}`} />{mode === 'live' ? t('order.live') : t('order.polling')}</p>
      </header>

      {order.payment_method !== 'cash' && order.payment_status !== 'paid' && !terminal && (
        <Card className="mt-6 flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm">{order.payment_status === 'failed' ? t('order.paymentFailed') : t('order.paymentPending')}</p>
          <Button size="sm" onClick={pay}>{t('order.payNow')}</Button>
        </Card>
      )}

      <Card className="mt-6 p-6">
        {terminal ? (
          <div className="text-center"><Badge tone="danger" className="text-sm">{statusLabel(order.status)}</Badge>{order.cancellation_reason && <p className="mt-2 text-sm text-muted">{order.cancellation_reason}</p>}</div>
        ) : (
          <ol className="relative space-y-5" aria-label="Order status">
            <div className="absolute inset-y-2 start-[15px] w-0.5 bg-line" aria-hidden="true" />
            <motion.div className="absolute start-[15px] top-2 w-0.5 origin-top bg-brand" aria-hidden="true" initial={false}
              animate={{ height: `${(Math.max(0, currentIdx) / (flow.length - 1)) * 100}%` }} transition={springs.soft} />
            {flow.map((s, i) => {
              const done = i <= currentIdx;
              const active = i === currentIdx;
              return (
                <li key={s} className="relative flex items-center gap-4" aria-current={active ? 'step' : undefined}>
                  <motion.span initial={false} animate={{ scale: active ? 1.15 : 1, backgroundColor: done ? 'var(--brand)' : 'var(--surface)' }} transition={springs.bouncy}
                    className="relative z-10 grid size-8 place-items-center rounded-full border-2 border-[var(--brand)] text-white">
                    {done && <Icon name="check" size={16} />}
                    {active && <span className="absolute inset-0 animate-ping rounded-full bg-brand/30" />}
                  </motion.span>
                  <div className="flex-1"><p className={done ? 'font-bold' : 'text-muted'}>{statusLabel(s)}</p></div>
                  {at(s) && <time className="text-sm text-muted tabular">{formatTime(at(s)!, tz)}</time>}
                </li>
              );
            })}
          </ol>
        )}
      </Card>

      <Card className="mt-6 p-6">
        <ul className="divide-y divide-line">
          {order.items?.map((i) => (
            <li key={i.id} className="flex gap-4 py-4">
              <div className="grid w-20 shrink-0 place-items-center rounded-2xl bg-surface-2">{i.layers.length > 0 && <FoodStack layers={toVisualLayers(i.layers)} layout={i.layout} size="xs" />}</div>
              <div className="flex-1">
                <div className="flex justify-between gap-3"><p className="font-bold">{i.quantity}× {i.product_name}</p><span className="tabular">{formatMoney(i.line_total, order.currency)}</span></div>
                <ChangeList changes={i.changes} className="mt-1" />
                {i.slots.map((s, k) => <p key={k} className="text-xs text-muted">{s.name}: {s.product_name}</p>)}
                {order.reviewable && user && i.product_id && <button className="mt-2 text-sm font-semibold text-brand" onClick={() => setReviewFor({ id: i.product_id!, name: i.product_name })}>{t('order.review')}</button>}
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-4 space-y-1 border-t border-line pt-4 text-sm">
          <Row label={t('common.subtotal')} v={order.subtotal} c={order.currency} />
          {order.discount_total > 0 && <Row label={`${t('common.discount')}${order.coupon_code ? ` (${order.coupon_code})` : ''}`} v={-order.discount_total} c={order.currency} />}
          {order.type === 'delivery' && <Row label={t('common.delivery')} v={order.delivery_fee} c={order.currency} />}
          {order.tax_total > 0 && <Row label={t('common.tax')} v={order.tax_total} c={order.currency} />}
          <div className="flex justify-between pt-1 text-lg font-black"><span>{t('common.total')}</span><Price value={order.total} currency={order.currency} /></div>
        </div>
      </Card>

      <div className="mt-6 flex flex-wrap justify-center gap-2 no-print">
        <Button variant="outline" icon="printer" onClick={() => window.print()}>{t('order.receipt')}</Button>
        {user && <Button variant="outline" icon="rotateCcw" onClick={reorder}>{t('order.reorder')}</Button>}
        {canCancel && <Button variant="ghost" className="text-danger" onClick={() => setConfirmCancel(true)}>{t('order.cancel')}</Button>}
        <Link to="/menu"><Button variant="ghost">{t('cart.continue')}</Button></Link>
      </div>

      <ConfirmDialog open={confirmCancel} onClose={() => setConfirmCancel(false)} title={t('order.cancel')} message={t('order.cancelConfirm')} confirmLabel={t('order.cancel')} danger onConfirm={cancel} />
      <AnimatePresence>{reviewFor && <ReviewModal product={reviewFor} onClose={() => setReviewFor(null)} />}</AnimatePresence>
    </div>
  );
}

function Row({ label, v, c }: { label: string; v: number; c: string }) {
  return <div className="flex justify-between"><span className="text-muted">{label}</span><span className="tabular">{v < 0 ? '−' : ''}{formatMoney(Math.abs(v), c)}</span></div>;
}

function ReviewModal({ product, onClose }: { product: { id: number; name: string }; onClose: () => void }) {
  const t = useT();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await api.post(`/me/reviews/${product.id}`, { rating, comment: comment || null });
      toast.success('★ ' + rating);
      onClose();
    } catch (e) { toast.error((e as ApiError).message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`${t('order.review')} · ${product.name}`} size="sm"
      footer={<Button onClick={submit} loading={busy}>{t('common.save')}</Button>}>
      <div className="mb-3 flex justify-center gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} role="radio" aria-checked={rating === n} aria-label={`${n}`} onClick={() => setRating(n)}>
            <Icon name="star" size={32} className={n <= rating ? 'fill-warning text-warning' : 'text-line'} />
          </button>
        ))}
      </div>
      <Textarea value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} rows={3} aria-label={t('common.notes')} />
    </Modal>
  );
}
