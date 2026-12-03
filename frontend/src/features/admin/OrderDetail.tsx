import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Badge, Button, ErrorState, Select, Skeleton, Textarea } from '@/components/ui';
import { ChangeList } from '@/features/cart/CartContents';
import { FoodStack, toVisualLayers } from '@/food/FoodStack';
import { useApi } from '@/hooks/useApi';
import { api, ApiError } from '@/lib/api';
import { formatDateTime, formatMoney, formatTime } from '@/lib/money';
import { useAuth } from '@/store/auth';
import { useRestaurant } from '@/store/restaurant';
import { toast } from '@/store/toast';
import type { AdminOrder, OrderStatus } from '@/types/api';
import { STATUS_TONE } from './Orders';
import { PageHeader, Panel } from './ui';

const NEXT: Partial<Record<OrderStatus, OrderStatus[]>> = {
  pending: ['confirmed', 'rejected', 'cancelled'], confirmed: ['preparing', 'cancelled'], preparing: ['ready', 'cancelled'],
  ready: ['out_for_delivery', 'delivered', 'cancelled'], out_for_delivery: ['delivered'], delivered: ['refunded'], cancelled: ['refunded'], rejected: ['refunded'],
};

export default function OrderDetail() {
  const { id } = useParams();
  const can = useAuth((s) => s.can);
  const tz = useRestaurant((s) => s.restaurant?.timezone);
  const { data: o, error, reload, setData } = useApi((s) => api.get<AdminOrder>(`/admin/orders/${id}`, undefined, s), [id]);
  const drivers = useApi((s) => api.get<{ id: number; name: string }[]>('/admin/drivers', undefined, s), []);
  const [notes, setNotes] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!o) return <Skeleton className="h-96" />;

  const run = async (fn: () => Promise<AdminOrder>) => {
    setBusy(true);
    try { setData(await fn()); toast.success('Saved'); } catch (e) { toast.error((e as ApiError).message); } finally { setBusy(false); }
  };
  const status = (s: OrderStatus) => run(() => api.patch<AdminOrder>(`/admin/orders/${o.id}/status`, { status: s, note: s === 'cancelled' || s === 'rejected' ? 'Cancelled by staff' : undefined }));
  const patch = (body: Record<string, unknown>) => run(() => api.patch<AdminOrder>(`/admin/orders/${o.id}`, body));
  const allowed = (NEXT[o.status] ?? []).filter((s) => (s !== 'out_for_delivery' || o.type === 'delivery') && (s !== 'refunded' || can('orders.manage')));

  return (
    <div>
      <PageHeader title={`Order #${o.number}`} subtitle={`${formatDateTime(o.placed_at, undefined, tz)} · ${o.type.replace('_', '-')}`} actions={<>
        <Link to="/admin/orders"><Button variant="ghost">← Orders</Button></Link>
        <Button variant="outline" icon="printer" onClick={() => window.print()}>Print receipt</Button>
      </>} />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Panel title="Items">
            <ul className="divide-y divide-line">
              {o.items?.map((i) => (
                <li key={i.id} className="flex gap-4 py-3">
                  <div className="grid w-20 shrink-0 place-items-center rounded-xl bg-surface-2">{i.layers.length > 0 && <FoodStack layers={toVisualLayers(i.layers)} layout={i.layout} size="xs" />}</div>
                  <div className="flex-1">
                    <div className="flex justify-between"><p className="font-bold">{i.quantity}× {i.product_name}</p><span className="tabular">{formatMoney(i.line_total, o.currency)}</span></div>
                    <p className="text-xs text-muted">Base {formatMoney(i.base_price, o.currency)} + options {formatMoney(i.options_price, o.currency)} = {formatMoney(i.unit_price, o.currency)} each · {i.calories} kcal</p>
                    <ChangeList changes={i.changes} className="mt-1" />
                    {i.slots.map((s, k) => <p key={k} className="text-xs text-muted">{s.name}: {s.product_name}</p>)}
                    {i.layers.length > 0 && <p className="mt-1 text-xs text-muted">Stack (bottom→top): {i.layers.map((l) => l.name + (l.quantity > 1 ? ` ×${l.quantity}` : '')).join(' · ')}</p>}
                    {i.notes && <p className="mt-1 text-sm italic">“{i.notes}”</p>}
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-4 space-y-1 border-t border-line pt-3 text-sm">
              {([['Subtotal', o.subtotal], [`Discount${o.coupon_code ? ` (${o.coupon_code})` : ''}`, -o.discount_total], ['Delivery', o.delivery_fee], ['Tax', o.tax_total]] as const).map(([l, v]) => v !== 0 && (
                <div key={l} className="flex justify-between"><span className="text-muted">{l}</span><span className="tabular">{v < 0 ? '−' : ''}{formatMoney(Math.abs(v), o.currency)}</span></div>
              ))}
              <div className="flex justify-between text-lg font-black"><span>Total</span><span>{formatMoney(o.total, o.currency)}</span></div>
            </div>
          </Panel>
          <Panel title="Status history">
            <ol className="space-y-2 text-sm">
              {o.history?.map((h, i) => (
                <li key={i} className="flex gap-3"><time className="w-14 shrink-0 tabular text-muted">{formatTime(h.at, tz)}</time><Badge tone={STATUS_TONE[h.to]}>{h.to.replace(/_/g, ' ')}</Badge><span className="text-muted">{h.by ?? 'Customer'}{h.note ? ` · ${h.note}` : ''}</span></li>
              ))}
            </ol>
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Status">
            <Badge tone={STATUS_TONE[o.status]} className="text-sm">{o.status.replace(/_/g, ' ')}</Badge>
            <div className="mt-3 flex flex-wrap gap-2">
              {allowed.map((s) => <Button key={s} size="sm" loading={busy} variant={['cancelled', 'rejected', 'refunded'].includes(s) ? 'ghost' : 'primary'} onClick={() => status(s)}>{s.replace(/_/g, ' ')}</Button>)}
            </div>
            {can('orders.manage') && (
              <div className="mt-4 space-y-3">
                <Select label="Priority" value={o.priority} onChange={(e) => patch({ priority: e.target.value })}><option value="normal">Normal</option><option value="high">Priority</option></Select>
                {o.type === 'delivery' && (
                  <Select label="Driver" value={o.driver?.id ?? ''} onChange={(e) => patch({ driver_id: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">Unassigned</option>{drivers.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </Select>
                )}
              </div>
            )}
          </Panel>
          <Panel title="Customer">
            <p className="font-semibold">{o.customer_name}</p>
            <p className="text-sm"><a href={`tel:${o.customer_phone}`} dir="ltr" className="text-brand">{o.customer_phone}</a></p>
            {o.customer_email && <p className="text-sm text-muted">{o.customer_email}</p>}
            {o.delivery_address && <p className="mt-2 text-sm">{[o.delivery_address.line1, o.delivery_address.building, o.delivery_address.floor && `Floor ${o.delivery_address.floor}`, o.delivery_address.apartment && `Apt ${o.delivery_address.apartment}`, o.delivery_address.city].filter(Boolean).join(', ')}{o.zone ? ` · ${o.zone}` : ''}</p>}
            {o.delivery_address?.delivery_instructions && <p className="mt-1 text-xs text-muted">{o.delivery_address.delivery_instructions}</p>}
            {o.table_number && <p className="mt-2 text-sm">Table {o.table_number}</p>}
            {o.notes && <p className="mt-2 rounded-lg bg-surface-2 p-2 text-sm">“{o.notes}”</p>}
          </Panel>
          <Panel title="Payment">
            {o.payments?.map((p, i) => <p key={i} className="text-sm">{p.provider} · <Badge tone={p.status === 'paid' ? 'success' : p.status === 'failed' ? 'danger' : 'neutral'}>{p.status}</Badge> {formatMoney(p.amount, o.currency)}{p.paid_at ? ` · ${formatTime(p.paid_at, tz)}` : ''}</p>)}
          </Panel>
          {can('orders.manage') && (
            <Panel title="Internal notes (staff only)">
              <Textarea value={notes ?? o.internal_notes ?? ''} onChange={(e) => setNotes(e.target.value)} rows={3} aria-label="Internal notes" />
              <Button size="sm" className="mt-2" disabled={notes === null} onClick={() => patch({ internal_notes: notes })}>Save note</Button>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
