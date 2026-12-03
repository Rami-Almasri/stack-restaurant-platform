import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { Badge, Button, Card, EmptyState, Icon, Price } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { formatTime } from '@/lib/money';
import { useRealtime } from '@/lib/realtime';
import { useAuth } from '@/store/auth';
import { useRestaurant } from '@/store/restaurant';
import { toast } from '@/store/toast';
import type { AdminOrder } from '@/types/api';

/** Delivery driver dashboard: assigned orders only (enforced by the API). */
export default function DriverPage() {
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const tz = useRestaurant((s) => s.restaurant?.timezone);
  const [orders, setOrders] = useState<AdminOrder[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const load = useCallback(() => api.get<AdminOrder[]>('/driver/orders').then(setOrders).catch(() => undefined), []);
  const mode = useRealtime(user ? `private:driver.${user.id}` : null, 'order.status', () => void load(), load, 15000);

  const update = async (o: AdminOrder, status: 'out_for_delivery' | 'delivered') => {
    setBusy(o.id);
    try {
      await api.patch(`/driver/orders/${o.id}/status`, { status });
      await load();
    } catch (e) { toast.error((e as ApiError).message); } finally { setBusy(null); }
  };

  const mapUrl = (o: AdminOrder) => {
    const a = o.delivery_address;
    if (a?.latitude && a?.longitude) return `https://www.openstreetmap.org/?mlat=${a.latitude}&mlon=${a.longitude}#map=17/${a.latitude}/${a.longitude}`;
    return `https://www.openstreetmap.org/search?query=${encodeURIComponent([a?.line1, a?.building, a?.city].filter(Boolean).join(', '))}`;
  };

  return (
    <div className="mx-auto min-h-dvh max-w-xl px-4 py-6">
      <header className="mb-4 flex items-center justify-between">
        <div><Link to="/" className="text-xl font-black">Deliveries</Link><p className="text-xs text-muted">{user?.name} · {mode === 'live' ? 'Live' : 'Auto-refresh'}</p></div>
        <Button size="sm" variant="ghost" icon="logout" onClick={() => void logout()}>Sign out</Button>
      </header>
      {orders && orders.length === 0 && <EmptyState icon="truck" title="No deliveries assigned right now" />}
      <ul className="space-y-3">
        {orders?.map((o) => (
          <Card as="li" key={o.id} className="p-4">
            <div className="flex items-start justify-between">
              <div><p className="text-2xl font-black">#{o.number}</p><p className="text-sm text-muted">{o.customer_name}</p></div>
              <Badge tone={o.status === 'out_for_delivery' ? 'brand' : o.status === 'delivered' ? 'success' : 'neutral'}>{o.status.replace(/_/g, ' ')}</Badge>
            </div>
            <div className="mt-3 space-y-1 text-sm">
              <p className="flex gap-2"><Icon name="mapPin" size={16} className="mt-0.5 shrink-0" />{[o.delivery_address?.line1, o.delivery_address?.building, o.delivery_address?.floor && `Floor ${o.delivery_address.floor}`, o.delivery_address?.apartment && `Apt ${o.delivery_address.apartment}`, o.delivery_address?.city].filter(Boolean).join(', ')}</p>
              {o.delivery_address?.delivery_instructions && <p className="rounded-lg bg-surface-2 p-2 text-xs">{o.delivery_address.delivery_instructions}</p>}
              {o.notes && <p className="text-xs italic text-muted">“{o.notes}”</p>}
              <p className="text-xs text-muted">Ready {o.estimated_ready_at ? formatTime(o.estimated_ready_at, tz) : ''} · {o.payment_method === 'cash' && o.payment_status !== 'paid' ? <>Collect <Price value={o.total} currency={o.currency} className="font-bold text-ink" /></> : 'Paid'}</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={`tel:${o.customer_phone}`}><Button size="sm" variant="outline" icon="bell">Call</Button></a>
              <a href={mapUrl(o)} target="_blank" rel="noreferrer"><Button size="sm" variant="outline" icon="mapPin">Map</Button></a>
              {o.status === 'ready' && <Button size="sm" loading={busy === o.id} onClick={() => update(o, 'out_for_delivery')}>Picked up</Button>}
              {o.status === 'out_for_delivery' && <Button size="sm" loading={busy === o.id} className="!bg-[#2f9e44]" onClick={() => update(o, 'delivered')}>Delivered</Button>}
            </div>
          </Card>
        ))}
      </ul>
    </div>
  );
}
