import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { springs } from '@/animations/presets';
import { Badge, Button, cn, Icon, IconButton } from '@/components/ui';
import { useT } from '@/i18n';
import { api, ApiError } from '@/lib/api';
import { formatTime } from '@/lib/money';
import { useRealtime } from '@/lib/realtime';
import { useRestaurant } from '@/store/restaurant';
import { toast } from '@/store/toast';
import { useUi } from '@/store/ui';
import type { KitchenOrder, OrderStatus } from '@/types/api';

type Column = 'new' | 'preparing' | 'ready' | 'completed';
const COLUMN_OF: Record<OrderStatus, Column | null> = {
  pending: 'new', confirmed: 'new', preparing: 'preparing', ready: 'ready',
  out_for_delivery: 'completed', delivered: 'completed', cancelled: null, rejected: null, refunded: null,
};
const COLUMNS: { key: Column; label: string; tone: string }[] = [
  { key: 'new', label: 'New', tone: 'bg-[#3b5bdb]' },
  { key: 'preparing', label: 'Preparing', tone: 'bg-[#f08c00]' },
  { key: 'ready', label: 'Ready', tone: 'bg-[#2f9e44]' },
  { key: 'completed', label: 'Completed', tone: 'bg-[#495057]' },
];

/** Short, subtle chime via WebAudio (no audio file to load). */
function chime() {
  try {
    const ctx = new AudioContext();
    [880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.14);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + i * 0.14 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.14 + 0.35);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.14);
      o.stop(ctx.currentTime + i * 0.14 + 0.4);
    });
  } catch { /* audio blocked until user interaction */ }
}

export default function KitchenPage() {
  const t = useT();
  const restaurant = useRestaurant((s) => s.restaurant);
  const { kitchenSound, setKitchenSound } = useUi();
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [now, setNow] = useState(Date.now());
  const [busyId, setBusyId] = useState<number | null>(null);
  const known = useRef<Set<number>>(new Set());
  const first = useRef(true);
  const soundRef = useRef(kitchenSound);
  soundRef.current = kitchenSound;

  const ingest = useCallback((list: KitchenOrder[]) => {
    const fresh = list.filter((o) => !known.current.has(o.id) && o.status === 'pending');
    list.forEach((o) => known.current.add(o.id));
    if (!first.current && fresh.length && soundRef.current) chime();
    first.current = false;
    setOrders(list);
  }, []);

  const load = useCallback(() => api.get<KitchenOrder[]>('/kitchen/orders').then(ingest).catch(() => undefined), [ingest]);

  const mode = useRealtime<{ order: KitchenOrder }>(restaurant ? `private:kitchen.${restaurant.id}` : null, 'order.placed', (m) => {
    if (soundRef.current) chime();
    known.current.add(m.order.id);
    setOrders((list) => [...list.filter((o) => o.id !== m.order.id), m.order]);
  }, load, 10000);
  useRealtime<{ order: KitchenOrder }>(restaurant ? `private:kitchen.${restaurant.id}` : null, 'order.status', (m) => {
    setOrders((list) => list.some((o) => o.id === m.order.id) ? list.map((o) => (o.id === m.order.id ? m.order : o)) : [...list, m.order]);
  }, () => undefined, 600000);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const move = async (o: KitchenOrder, status: OrderStatus, note?: string) => {
    setBusyId(o.id);
    try {
      const updated = await api.patch<KitchenOrder>(`/kitchen/orders/${o.id}/status`, { status, note });
      setOrders((list) => list.map((x) => (x.id === o.id ? updated : x)));
    } catch (e) { toast.error((e as ApiError).message); } finally { setBusyId(null); }
  };

  const byColumn = useMemo(() => {
    const map: Record<Column, KitchenOrder[]> = { new: [], preparing: [], ready: [], completed: [] };
    for (const o of orders) {
      const c = COLUMN_OF[o.status];
      if (c) map[c].push(o);
    }
    map.completed.sort((a, b) => b.placed_at.localeCompare(a.placed_at));
    return map;
  }, [orders]);

  return (
    <div className="dark min-h-dvh bg-[#0d0b09] text-[#f6eee6]" dir="ltr">
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
        <Link to="/" className="text-lg font-black">{restaurant?.name ?? 'STACK.'} <span className="font-semibold text-white/50">Kitchen</span></Link>
        <Badge tone={mode === 'live' ? 'success' : 'warning'} className="ms-2">{mode === 'live' ? '● Live' : '● Polling'}</Badge>
        <span className="ms-auto text-sm text-white/60 tabular">{new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        <IconButton icon={kitchenSound ? 'volume' : 'volumeOff'} label={kitchenSound ? 'Mute' : 'Unmute'} className="text-white hover:bg-white/10" onClick={() => { setKitchenSound(!kitchenSound); if (!kitchenSound) chime(); }} />
        <IconButton icon="rotateCcw" label={t('common.retry')} className="text-white hover:bg-white/10" onClick={() => void load()} />
      </header>
      <LayoutGroup>
        <div className="grid gap-3 p-3 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((col) => (
            <section key={col.key} aria-label={col.label} className="flex min-h-[40vh] flex-col rounded-2xl bg-white/[0.04] p-2">
              <h2 className="mb-2 flex items-center gap-2 px-2 py-1 text-sm font-black uppercase tracking-widest">
                <span className={cn('size-2.5 rounded-full', col.tone)} />{col.label}<span className="ms-auto rounded-full bg-white/10 px-2 text-xs tabular">{byColumn[col.key].length}</span>
              </h2>
              <div className="flex flex-col gap-2">
                <AnimatePresence mode="popLayout">
                  {byColumn[col.key].map((o) => <Ticket key={o.id} order={o} now={now} busy={busyId === o.id} onMove={move} tz={restaurant?.timezone} />)}
                </AnimatePresence>
              </div>
            </section>
          ))}
        </div>
      </LayoutGroup>
    </div>
  );
}

function Ticket({ order: o, now, busy, onMove, tz }: { order: KitchenOrder; now: number; busy: boolean; onMove: (o: KitchenOrder, s: OrderStatus, note?: string) => void; tz?: string }) {
  const start = o.status === 'preparing' && o.preparing_at ? o.preparing_at : o.placed_at;
  const mins = Math.max(0, Math.floor((now - new Date(start).getTime()) / 60000));
  const late = o.status !== 'ready' && o.status !== 'delivered' && o.status !== 'out_for_delivery' && mins >= 15;
  const unpaid = o.payment_method !== 'cash' && o.payment_status !== 'paid';
  const done = o.status === 'delivered' || o.status === 'out_for_delivery';
  const print = () => {
    const w = window.open('', '_blank', 'width=380,height=600');
    if (!w) return;
    const lines = o.items.map((i) => `<h3>${i.quantity}× ${escape(i.name)}</h3><ul>${i.instructions.map((x) => `<li>${x.change === 'removed' ? 'NO ' : x.change === 'chosen' ? '' : '+ '}${escape(x.name)}${x.quantity > 1 ? ' ×' + x.quantity : ''}</li>`).join('')}</ul>${i.notes ? `<p>“${escape(i.notes)}”</p>` : ''}`).join('');
    w.document.write(`<html><head><title>#${o.number}</title><style>body{font:14px monospace;padding:8px}h1{font-size:28px;margin:0}h3{margin:10px 0 2px}ul{margin:0;padding-left:16px}</style></head><body><h1>#${o.number}</h1><p>${o.type.toUpperCase()}${o.table_number ? ' · TABLE ' + o.table_number : ''} · ${escape(o.customer_name)}</p>${lines}${o.notes ? `<p><b>NOTE:</b> ${escape(o.notes)}</p>` : ''}<script>print();setTimeout(()=>close(),300)</script></body></html>`);
    w.document.close();
  };

  return (
    <motion.article layout layoutId={`ticket-${o.id}`} initial={{ opacity: 0, scale: 0.9, y: -20 }} animate={{ opacity: done ? 0.55 : 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }} transition={springs.soft}
      className={cn('rounded-xl border bg-[#1a1612] p-3', o.priority === 'high' ? 'border-[#e8590c]' : late ? 'border-[#d6336c]' : 'border-white/10', o.status === 'pending' && 'ring-2 ring-[#3b5bdb]/60')}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-2xl font-black tabular">#{o.number}</p>
          <p className="text-xs text-white/60">{o.customer_name} · {o.type === 'dine_in' ? `Table ${o.table_number}` : o.type}{o.scheduled_for ? ` · ⏰ ${formatTime(o.scheduled_for, tz)}` : ''}</p>
        </div>
        <div className="text-end">
          <p className={cn('text-lg font-black tabular', late ? 'text-[#ff8fab]' : 'text-white/80')}>{mins}′</p>
          {o.priority === 'high' && <Badge tone="brand">Priority</Badge>}
          {unpaid && <Badge tone="danger">Unpaid</Badge>}
        </div>
      </div>
      <ul className="mt-2 space-y-2">
        {o.items.map((i) => (
          <li key={i.id} className="rounded-lg bg-white/[0.04] p-2">
            <p className="font-bold"><span className="text-[#ffa94d]">{i.quantity}×</span> {i.name}</p>
            {i.instructions.length > 0 && (
              <ul className="mt-1 space-y-0.5 text-sm">
                {i.instructions.map((x, k) => (
                  <li key={k} className={x.change === 'removed' ? 'font-bold text-[#ff8fab]' : x.change === 'extra' || x.change === 'added' ? 'font-bold text-[#8ce99a]' : 'text-white/80'}>
                    {x.change === 'removed' ? '✕ No ' : x.change === 'chosen' ? '• ' : '+ '}{x.name}{x.quantity > 1 ? ` ×${x.quantity}` : ''}
                  </li>
                ))}
              </ul>
            )}
            {i.slots.map((s, k) => <p key={k} className="text-sm text-white/70">{s.name}: <b>{s.product_name}</b>{s.instructions.length ? ` — ${s.instructions.map((x) => (x.change === 'removed' ? `no ${x.name}` : x.name)).join(', ')}` : ''}</p>)}
            {i.notes && <p className="mt-1 text-sm italic text-[#ffd43b]">“{i.notes}”</p>}
          </li>
        ))}
      </ul>
      {o.notes && <p className="mt-2 rounded-lg bg-[#ffd43b]/10 p-2 text-sm text-[#ffd43b]"><Icon name="info" size={14} className="me-1 inline" />{o.notes}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {o.status === 'pending' && <><Button size="sm" loading={busy} disabled={unpaid} onClick={() => onMove(o, 'confirmed')}>Accept</Button><Button size="sm" variant="ghost" className="text-white/70" onClick={() => onMove(o, 'rejected', 'Rejected by kitchen')}>Reject</Button></>}
        {o.status === 'confirmed' && <Button size="sm" loading={busy} onClick={() => onMove(o, 'preparing')}>Start preparing</Button>}
        {o.status === 'preparing' && <Button size="sm" loading={busy} className="!bg-[#2f9e44]" onClick={() => onMove(o, 'ready')}>Mark ready</Button>}
        {o.status === 'ready' && o.type !== 'delivery' && <Button size="sm" loading={busy} variant="outline" onClick={() => onMove(o, 'delivered')}>Picked up</Button>}
        {o.status === 'ready' && o.type === 'delivery' && <Button size="sm" loading={busy} variant="outline" onClick={() => onMove(o, 'out_for_delivery')}>Handed to driver</Button>}
        <IconButton icon="printer" label="Print ticket" size={34} className="ms-auto text-white/70 hover:bg-white/10" onClick={print} />
      </div>
    </motion.article>
  );
}

function escape(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
