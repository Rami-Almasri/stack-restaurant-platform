import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button, Card, cn, EmptyState, Icon, Input, Select, Textarea } from '@/components/ui';
import { TotalsBlock } from '@/features/cart/CartContents';
import { useApi } from '@/hooks/useApi';
import { useT } from '@/i18n';
import { track } from '@/lib/analytics';
import { api, ApiError, newIdempotencyKey } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { useSeo } from '@/lib/seo';
import { useAuth } from '@/store/auth';
import { useCart } from '@/store/cart';
import { useRestaurant } from '@/store/restaurant';
import { toast } from '@/store/toast';
import { useUi } from '@/store/ui';
import type { Address, Order, OrderType } from '@/types/api';

interface NewAddress { recipient_name: string; phone: string; line1: string; building: string; floor: string; apartment: string; city: string; delivery_instructions: string; latitude: number | null; longitude: number | null }

export default function Checkout() {
  const t = useT();
  const navigate = useNavigate();
  useSeo();
  const restaurant = useRestaurant((s) => s.restaurant);
  const user = useAuth((s) => s.user);
  const table = useUi((s) => s.table);
  const { cart, quote, reset, load } = useCart();
  const addresses = useApi((s) => api.get<Address[]>('/me/addresses', undefined, s), [user?.id], !!user);
  const idempotencyKey = useRef(newIdempotencyKey());

  const types = useMemo(() => (restaurant?.order_types ?? []).filter((x) => x !== 'dine_in' || table), [restaurant, table]);
  const [type, setType] = useState<OrderType>(table ? 'dine_in' : 'delivery');
  const [addressId, setAddressId] = useState<number | 'new' | null>(null);
  const [addr, setAddr] = useState<NewAddress>({ recipient_name: '', phone: '', line1: '', building: '', floor: '', apartment: '', city: restaurant?.contact.city ?? '', delivery_instructions: '', latitude: null, longitude: null });
  const [zoneId, setZoneId] = useState<number | null>(null);
  const [when, setWhen] = useState<'asap' | 'later'>('asap');
  const [scheduledFor, setScheduledFor] = useState('');
  const [contact, setContact] = useState({ name: user?.name ?? '', phone: user?.phone ?? '', email: user?.email ?? '' });
  const [payment, setPayment] = useState('cash');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => { track('checkout_started'); }, []);
  useEffect(() => { if (types.length && !types.includes(type)) setType(types[0]); }, [types, type]);
  useEffect(() => { if (restaurant && !restaurant.is_open) setWhen('later'); }, [restaurant]);
  useEffect(() => {
    if (user) setContact((c) => ({ name: c.name || user.name, phone: c.phone || (user.phone ?? ''), email: c.email || user.email }));
  }, [user]);
  useEffect(() => {
    const list = addresses.data ?? [];
    if (addressId === null) setAddressId(list.find((a) => a.is_default)?.id ?? list[0]?.id ?? 'new');
  }, [addresses.data, addressId]);

  const selectedAddress = typeof addressId === 'number' ? addresses.data?.find((a) => a.id === addressId) : null;
  const lat = selectedAddress?.latitude ?? addr.latitude;
  const lng = selectedAddress?.longitude ?? addr.longitude;

  // Live server quote for the chosen order type / zone (delivery fee, coupon eligibility, tax).
  useEffect(() => {
    if (!cart?.items.length) return;
    void quote({ type, zone_id: type === 'delivery' && !lat ? zoneId : null, latitude: type === 'delivery' ? lat : null, longitude: type === 'delivery' ? lng : null, phone: contact.phone || undefined }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, zoneId, lat, lng]);

  if (!cart || !cart.items.length) {
    return <div className="mx-auto max-w-xl px-4 py-12"><EmptyState icon="cart" title={t('cart.empty')} text={t('cart.emptyHint')} action={<Link to="/menu"><Button>{t('home.ctaMenu')}</Button></Link>} /></div>;
  }

  const q = cart.quote;
  const minSchedule = new Date(Date.now() + (restaurant?.prep_time_minutes ?? 15) * 60000 + 5 * 60000);
  const maxSchedule = new Date(Date.now() + (restaurant?.scheduling.max_days ?? 3) * 86400000);
  const toLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  const locate = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => setAddr((a) => ({ ...a, latitude: Math.round(pos.coords.latitude * 1e6) / 1e6, longitude: Math.round(pos.coords.longitude * 1e6) / 1e6 })),
      () => toast.info(t('checkout.zone')),
      { enableHighAccuracy: false, timeout: 8000 },
    );
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body: Record<string, unknown> = {
      type, payment_method: payment, customer_name: contact.name, customer_phone: contact.phone, customer_email: contact.email || null,
      notes: notes || null, scheduled_for: when === 'later' && scheduledFor ? new Date(scheduledFor).toISOString() : null,
    };
    if (type === 'delivery') {
      if (typeof addressId === 'number') body.address_id = addressId;
      else body.address = { ...addr, recipient_name: addr.recipient_name || contact.name, phone: addr.phone || contact.phone };
      if (!lat) body.delivery_zone_id = zoneId;
    }
    if (type === 'dine_in') body.table_token = table?.token;
    try {
      const order = await api.post<Order>('/orders', body, { 'Idempotency-Key': idempotencyKey.current });
      track('order_completed', { order: order.number, total: order.total });
      reset();
      void load();
      if (order.checkout_url) {
        window.location.assign(order.checkout_url);
        return;
      }
      navigate(`/orders/${order.tracking_token}?new=1`, { replace: true });
    } catch (err) {
      const apiErr = err as ApiError;
      setError(apiErr);
      toast.error(apiErr.message);
      // Retrying after a validation/domain error is a *new* attempt; after a network error keep the
      // same key so a request that did reach the server can't create a second order.
      if (!apiErr.isNetwork) idempotencyKey.current = newIdempotencyKey();
    } finally {
      setBusy(false);
    }
  };

  const typeIcon: Record<OrderType, 'truck' | 'bag' | 'chef'> = { delivery: 'truck', pickup: 'bag', dine_in: 'chef' };
  const fe = (f: string) => error?.field(f);

  return (
    <form onSubmit={submit} className="mx-auto grid max-w-6xl gap-8 px-4 py-8 md:px-6 lg:grid-cols-[1fr_380px]" noValidate>
      <div className="space-y-6">
        <h1 className="text-4xl font-black">{t('checkout.title')}</h1>

        <Card className="p-5">
          <h2 className="mb-3 text-lg font-bold">{t('checkout.howToGet')}</h2>
          <div className="grid grid-cols-3 gap-2" role="radiogroup">
            {types.map((ot) => (
              <button type="button" key={ot} role="radio" aria-checked={type === ot} onClick={() => setType(ot)}
                className={cn('flex flex-col items-center gap-1 rounded-2xl border p-3 text-sm font-semibold transition', type === ot ? 'border-brand bg-[color-mix(in_oklab,var(--brand)_8%,var(--surface))]' : 'border-line')}>
                <Icon name={typeIcon[ot]} />{ot === 'dine_in' && table ? t('checkout.table', { n: table.number }) : t(`checkout.${ot}`)}
              </button>
            ))}
          </div>
        </Card>

        {type === 'delivery' && (
          <Card className="space-y-4 p-5">
            <h2 className="text-lg font-bold">{t('checkout.address')}</h2>
            {(addresses.data?.length ?? 0) > 0 && (
              <div className="grid gap-2 sm:grid-cols-2">
                {addresses.data!.map((a) => (
                  <button type="button" key={a.id} onClick={() => setAddressId(a.id)} className={cn('rounded-2xl border p-3 text-start text-sm', addressId === a.id ? 'border-brand' : 'border-line')}>
                    <span className="font-semibold">{t(`account.${a.label}`)}</span><span className="block text-muted">{a.line1}{a.building ? `, ${a.building}` : ''}</span>
                  </button>
                ))}
                <button type="button" onClick={() => setAddressId('new')} className={cn('rounded-2xl border border-dashed p-3 text-sm font-semibold', addressId === 'new' ? 'border-brand' : 'border-line')}>+ {t('checkout.newAddress')}</button>
              </div>
            )}
            {addressId === 'new' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2"><Input label={t('checkout.line1')} value={addr.line1} onChange={(e) => setAddr({ ...addr, line1: e.target.value })} required autoComplete="street-address" error={fe('address.line1')} /></div>
                <Input label={t('checkout.building')} value={addr.building} onChange={(e) => setAddr({ ...addr, building: e.target.value })} />
                <div className="grid grid-cols-2 gap-3">
                  <Input label={t('checkout.floor')} value={addr.floor} onChange={(e) => setAddr({ ...addr, floor: e.target.value })} />
                  <Input label={t('checkout.apartment')} value={addr.apartment} onChange={(e) => setAddr({ ...addr, apartment: e.target.value })} />
                </div>
                <Input label={t('checkout.city')} value={addr.city} onChange={(e) => setAddr({ ...addr, city: e.target.value })} autoComplete="address-level2" />
                <div className="flex items-end"><Button type="button" variant="outline" icon="mapPin" onClick={locate}>{addr.latitude ? '✓ ' : ''}{t('checkout.useMyLocation')}</Button></div>
                <div className="sm:col-span-2"><Input label={t('checkout.instructions')} value={addr.delivery_instructions} onChange={(e) => setAddr({ ...addr, delivery_instructions: e.target.value })} /></div>
              </div>
            )}
            {!lat && (
              <Select label={t('checkout.zone')} value={zoneId ?? ''} onChange={(e) => setZoneId(Number(e.target.value) || null)} error={q?.delivery_error?.message}>
                <option value="">—</option>
                {restaurant?.delivery_zones.map((z) => <option key={z.id} value={z.id}>{z.name} · {formatMoney(z.fee, restaurant.currency)}</option>)}
              </Select>
            )}
            {lat && q?.delivery_zone && <p className="text-sm text-muted"><Icon name="mapPin" size={14} className="me-1 inline" />{q.delivery_zone.name}</p>}
            {lat && q?.delivery_error && <p className="text-sm text-danger" role="alert">{q.delivery_error.message}</p>}
          </Card>
        )}

        {restaurant?.scheduling.enabled && (
          <Card className="space-y-3 p-5">
            <h2 className="text-lg font-bold">{t('checkout.when')}</h2>
            {!restaurant.is_open && <p className="text-sm text-warning">{t('checkout.closedSchedule')}</p>}
            <div className="flex gap-2">
              <Button type="button" variant={when === 'asap' ? 'secondary' : 'outline'} disabled={!restaurant.is_open} onClick={() => setWhen('asap')}>{t('checkout.asap')}</Button>
              <Button type="button" variant={when === 'later' ? 'secondary' : 'outline'} onClick={() => setWhen('later')}>{t('checkout.schedule')}</Button>
            </div>
            {when === 'later' && <Input type="datetime-local" value={scheduledFor} min={toLocal(minSchedule)} max={toLocal(maxSchedule)} onChange={(e) => setScheduledFor(e.target.value)} aria-label={t('checkout.schedule')} required error={fe('scheduled_for')} />}
          </Card>
        )}

        <Card className="grid gap-3 p-5 sm:grid-cols-2">
          <h2 className="text-lg font-bold sm:col-span-2">{t('checkout.contact')}</h2>
          <Input label={t('checkout.name')} value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} required autoComplete="name" error={fe('customer_name')} />
          <Input label={t('checkout.phone')} type="tel" dir="ltr" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} required autoComplete="tel" error={fe('customer_phone')} />
          {!user && <div className="sm:col-span-2"><Input label={t('checkout.email')} type="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} required autoComplete="email" error={fe('customer_email')} /></div>}
        </Card>

        <Card className="space-y-3 p-5">
          <h2 className="text-lg font-bold">{t('checkout.payment')}</h2>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
            {restaurant?.payment_methods.map((m) => (
              <button type="button" key={m.key} role="radio" aria-checked={payment === m.key} onClick={() => setPayment(m.key)}
                className={cn('flex items-center gap-2 rounded-2xl border p-3 text-sm font-semibold', payment === m.key ? 'border-brand' : 'border-line')}>
                <Icon name={m.key === 'cash' ? 'bag' : 'tag'} />{m.key === 'cash' ? (type === 'delivery' ? t('checkout.cash') : t('checkout.cashPickup')) : t('checkout.stripe')}
              </button>
            ))}
          </div>
          <Textarea label={t('checkout.notes')} value={notes} maxLength={500} rows={2} onChange={(e) => setNotes(e.target.value)} />
        </Card>
      </div>

      <aside className="lg:sticky lg:top-20 lg:self-start">
        <Card className="space-y-4 p-5">
          <h2 className="text-lg font-bold">{t('checkout.summary')}</h2>
          <ul className="space-y-2 text-sm">
            {cart.items.map((i) => (
              <li key={i.id} className="flex justify-between gap-3">
                <span><span className="font-semibold">{i.quantity}×</span> {i.product.name}{i.changes.length > 0 && <span className="block text-xs text-muted">{i.changes.map((c) => (c.change === 'removed' ? `no ${c.name}` : c.name)).join(', ')}</span>}</span>
                <span className="tabular">{i.line_total !== null && restaurant ? formatMoney(i.line_total, restaurant.currency) : ''}</span>
              </li>
            ))}
          </ul>
          {q && restaurant && <TotalsBlock quote={q} currency={restaurant.currency} />}
          {error && !Object.keys(error.errors).length && <p className="rounded-xl bg-[color-mix(in_oklab,var(--danger)_10%,transparent)] p-3 text-sm text-danger" role="alert">{error.message}</p>}
          <Button type="submit" block size="lg" loading={busy} disabled={cart.has_issues || !restaurant?.accepting_orders}>
            {busy ? t('checkout.placing') : t('checkout.placeOrder', { total: q && restaurant ? formatMoney(q.totals.total, restaurant.currency) : '' })}
          </Button>
          <p className="text-center text-xs text-muted">{t('product.allergenNote')}</p>
        </Card>
      </aside>
    </form>
  );
}
