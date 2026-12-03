import qrcode from 'qrcode-generator';
import { useEffect, useState } from 'react';
import { Badge, Button, Input, Select, Skeleton, Switch, Tabs } from '@/components/ui';
import { useApi } from '@/hooks/useApi';
import { api, ApiError } from '@/lib/api';
import { useRestaurant } from '@/store/restaurant';
import { toast } from '@/store/toast';
import { MoneyInput, PageHeader, Panel, TrInput, type Tr } from './ui';

interface Hours { day_of_week: number; opens_at: string | null; closes_at: string | null; is_closed: boolean }
interface Special { date: string; opens_at: string | null; closes_at: string | null; is_closed: boolean; note: string | null }
interface Zone { id?: number; name: string; fee: number; min_order_amount: number; free_delivery_over: number | null; max_distance_km: number | null; extra_minutes: number; is_active: boolean }
interface Table { id: number; number: string; label: string | null; qr_token: string; is_active: boolean }
interface SettingsData {
  name: string; tagline: Tr; description: Tr; currency: string; default_locale: string; timezone: string; phone: string | null; email: string | null; address: string | null;
  city: string | null; country: string | null; latitude: number | null; longitude: number | null; tax_rate_bps: number; tax_inclusive: boolean; tax_on_delivery: boolean;
  delivery_enabled: boolean; pickup_enabled: boolean; dine_in_enabled: boolean; min_order_amount: number; prep_time_minutes: number; delivery_time_minutes: number;
  scheduling_enabled: boolean; max_schedule_days: number; accepting_orders: boolean; branding: { primary?: string; secondary?: string; radius?: string; font?: string; button_style?: string } | null;
  opening_hours: Hours[]; special_hours: Special[]; delivery_zones: Zone[]; tables: Table[]; timezones: string[]; frontend_url: string;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function Settings() {
  const { data, setData } = useApi((s) => api.get<SettingsData>('/admin/settings', undefined, s), []);
  const reloadPublic = useRestaurant((s) => s.load);
  const [tab, setTab] = useState<'general' | 'ordering' | 'branding' | 'hours' | 'zones' | 'tables'>('general');
  const [f, setF] = useState<SettingsData | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setF(data); }, [data]);
  if (!f) return <Skeleton className="h-96" />;
  const set = <K extends keyof SettingsData>(k: K, v: SettingsData[K]) => setF({ ...f, [k]: v });

  const save = async (fn: () => Promise<SettingsData>) => {
    setBusy(true);
    try { const r = await fn(); setData(r); setF(r); void reloadPublic(true); toast.success('Settings saved'); }
    catch (e) { toast.error(Object.values((e as ApiError).errors)[0]?.[0] ?? (e as ApiError).message); }
    finally { setBusy(false); }
  };
  const saveProfile = () => save(() => api.patch<SettingsData>('/admin/settings', {
    name: f.name, tagline: f.tagline, description: f.description, currency: f.currency, default_locale: f.default_locale, timezone: f.timezone, phone: f.phone, email: f.email,
    address: f.address, city: f.city, country: f.country, latitude: f.latitude, longitude: f.longitude, tax_rate_bps: f.tax_rate_bps, tax_inclusive: f.tax_inclusive,
    tax_on_delivery: f.tax_on_delivery, delivery_enabled: f.delivery_enabled, pickup_enabled: f.pickup_enabled, dine_in_enabled: f.dine_in_enabled, min_order_amount: f.min_order_amount,
    prep_time_minutes: f.prep_time_minutes, delivery_time_minutes: f.delivery_time_minutes, scheduling_enabled: f.scheduling_enabled, max_schedule_days: f.max_schedule_days,
    accepting_orders: f.accepting_orders, branding: f.branding ?? {},
  }));
  const saveHours = () => save(() => api.put<SettingsData>('/admin/settings/hours', {
    hours: f.opening_hours.map((h) => ({ ...h, opens_at: h.opens_at?.slice(0, 5) ?? null, closes_at: h.closes_at?.slice(0, 5) ?? null })),
    special: f.special_hours.map((s) => ({ ...s, date: s.date.slice(0, 10), opens_at: s.opens_at?.slice(0, 5) ?? null, closes_at: s.closes_at?.slice(0, 5) ?? null })),
  }));
  const saveZones = () => save(() => api.put<SettingsData>('/admin/settings/zones', { zones: f.delivery_zones }));

  return (
    <div>
      <PageHeader title="Settings" actions={<>
        <Switch checked={f.accepting_orders} onChange={(v) => { set('accepting_orders', v); void api.patch<SettingsData>('/admin/settings', { accepting_orders: v }).then((r) => { setData(r); void reloadPublic(true); toast.success(v ? 'Accepting orders' : 'Orders paused'); }); }} label={f.accepting_orders ? 'Accepting orders' : 'Orders paused'} />
      </>} />
      <Tabs value={tab} onChange={setTab} className="mb-4" items={[{ value: 'general', label: 'General' }, { value: 'ordering', label: 'Ordering & tax' }, { value: 'branding', label: 'Branding' }, { value: 'hours', label: 'Opening hours' }, { value: 'zones', label: 'Delivery zones' }, { value: 'tables', label: 'Tables & QR' }]} />

      {tab === 'general' && (
        <Panel actions={<Button loading={busy} onClick={saveProfile}>Save</Button>}>
          <div className="grid gap-4 md:grid-cols-2">
            <Input label="Restaurant name" value={f.name} onChange={(e) => set('name', e.target.value)} />
            <Select label="Default language" value={f.default_locale} onChange={(e) => set('default_locale', e.target.value)}><option value="en">English</option><option value="ar">العربية</option></Select>
            <div className="md:col-span-2"><TrInput label="Tagline" value={f.tagline} onChange={(v) => set('tagline', v)} /></div>
            <div className="md:col-span-2"><TrInput label="About" value={f.description} onChange={(v) => set('description', v)} textarea /></div>
            <Input label="Phone" value={f.phone ?? ''} onChange={(e) => set('phone', e.target.value)} />
            <Input label="Email" value={f.email ?? ''} onChange={(e) => set('email', e.target.value)} />
            <Input label="Address" value={f.address ?? ''} onChange={(e) => set('address', e.target.value)} />
            <Input label="City" value={f.city ?? ''} onChange={(e) => set('city', e.target.value)} />
            <Input label="Country (ISO, e.g. AE)" maxLength={2} value={f.country ?? ''} onChange={(e) => set('country', e.target.value.toUpperCase())} />
            <Select label="Timezone" value={f.timezone} onChange={(e) => set('timezone', e.target.value)}>{f.timezones.map((t) => <option key={t}>{t}</option>)}</Select>
            <Input label="Latitude" type="number" step="0.0000001" value={f.latitude ?? ''} onChange={(e) => set('latitude', e.target.value ? Number(e.target.value) : null)} />
            <Input label="Longitude" type="number" step="0.0000001" value={f.longitude ?? ''} onChange={(e) => set('longitude', e.target.value ? Number(e.target.value) : null)} />
          </div>
        </Panel>
      )}

      {tab === 'ordering' && (
        <Panel actions={<Button loading={busy} onClick={saveProfile}>Save</Button>}>
          <div className="flex flex-wrap gap-6">
            <Switch checked={f.delivery_enabled} onChange={(v) => set('delivery_enabled', v)} label="Delivery" />
            <Switch checked={f.pickup_enabled} onChange={(v) => set('pickup_enabled', v)} label="Pickup" />
            <Switch checked={f.dine_in_enabled} onChange={(v) => set('dine_in_enabled', v)} label="Dine-in (QR tables)" />
            <Switch checked={f.scheduling_enabled} onChange={(v) => set('scheduling_enabled', v)} label="Scheduled orders" />
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <Input label="Currency (ISO)" maxLength={3} value={f.currency} onChange={(e) => set('currency', e.target.value.toUpperCase())} hint="USD, EUR, AED, SAR, SYP…" />
            <MoneyInput label="Minimum order" value={f.min_order_amount} onChange={(v) => set('min_order_amount', v ?? 0)} />
            <Input label="Schedule up to (days ahead)" type="number" min={0} max={30} value={f.max_schedule_days} onChange={(e) => set('max_schedule_days', Number(e.target.value))} />
            <Input label="Preparation time (min)" type="number" min={1} value={f.prep_time_minutes} onChange={(e) => set('prep_time_minutes', Number(e.target.value))} />
            <Input label="Delivery time (min)" type="number" min={1} value={f.delivery_time_minutes} onChange={(e) => set('delivery_time_minutes', Number(e.target.value))} />
          </div>
          <h3 className="mb-2 mt-6 font-bold">Tax</h3>
          <div className="flex flex-wrap items-end gap-6">
            <div className="w-40"><Input label="Tax rate %" type="number" step="0.01" min={0} max={50} value={f.tax_rate_bps / 100} onChange={(e) => set('tax_rate_bps', Math.round(Number(e.target.value) * 100))} /></div>
            <Switch checked={f.tax_inclusive} onChange={(v) => set('tax_inclusive', v)} label="Prices already include tax" />
            <Switch checked={f.tax_on_delivery} onChange={(v) => set('tax_on_delivery', v)} label="Tax applies to delivery fee" />
          </div>
        </Panel>
      )}

      {tab === 'branding' && (
        <Panel actions={<Button loading={busy} onClick={saveProfile}>Save</Button>}>
          <div className="grid gap-4 md:grid-cols-3">
            <label className="text-sm">Primary colour<input type="color" className="mt-1 block h-11 w-full rounded-xl border border-line" value={f.branding?.primary ?? '#E8590C'} onChange={(e) => set('branding', { ...f.branding, primary: e.target.value })} /></label>
            <label className="text-sm">Secondary colour<input type="color" className="mt-1 block h-11 w-full rounded-xl border border-line" value={f.branding?.secondary ?? '#1B1410'} onChange={(e) => set('branding', { ...f.branding, secondary: e.target.value })} /></label>
            <Select label="Corner radius" value={f.branding?.radius ?? 'lg'} onChange={(e) => set('branding', { ...f.branding, radius: e.target.value })}>{['none', 'sm', 'md', 'lg', 'full'].map((r) => <option key={r}>{r}</option>)}</Select>
            <Select label="Button style" value={f.branding?.button_style ?? 'solid'} onChange={(e) => set('branding', { ...f.branding, button_style: e.target.value })}><option value="solid">Solid</option><option value="outline">Outline</option><option value="soft">Soft</option></Select>
            <Select label="Typography" value={f.branding?.font ?? 'jakarta'} onChange={(e) => set('branding', { ...f.branding, font: e.target.value })}><option value="jakarta">Modern sans</option><option value="inter">Neutral sans</option><option value="rounded">Rounded</option><option value="serif">Serif</option></Select>
          </div>
          <p className="mt-4 text-sm text-muted">Branding applies across the storefront as soon as you save. Contrast-critical text keeps safe defaults.</p>
        </Panel>
      )}

      {tab === 'hours' && (
        <Panel actions={<Button loading={busy} onClick={saveHours}>Save hours</Button>}>
          <div className="space-y-2">
            {[...Array(7).keys()].map((d) => {
              const h = f.opening_hours.find((x) => x.day_of_week === d) ?? { day_of_week: d, opens_at: '09:00', closes_at: '22:00', is_closed: true };
              const upd = (patch: Partial<Hours>) => set('opening_hours', [...f.opening_hours.filter((x) => x.day_of_week !== d), { ...h, ...patch }]);
              return (
                <div key={d} className="grid items-center gap-3 rounded-xl bg-surface-2 p-3 sm:grid-cols-[140px_auto_1fr_1fr]">
                  <b>{DAYS[d]}</b>
                  <Switch checked={!h.is_closed} onChange={(v) => upd({ is_closed: !v, opens_at: h.opens_at ?? '09:00', closes_at: h.closes_at ?? '22:00' })} label={h.is_closed ? 'Closed' : 'Open'} />
                  <Input type="time" aria-label="Opens" disabled={h.is_closed} value={h.opens_at?.slice(0, 5) ?? ''} onChange={(e) => upd({ opens_at: e.target.value })} />
                  <Input type="time" aria-label="Closes" disabled={h.is_closed} value={h.closes_at?.slice(0, 5) ?? ''} onChange={(e) => upd({ closes_at: e.target.value })} hint={h.closes_at && h.opens_at && h.closes_at <= h.opens_at ? 'Closes after midnight' : undefined} />
                </div>
              );
            })}
          </div>
          <h3 className="mb-2 mt-6 font-bold">Special days & holidays</h3>
          {f.special_hours.map((s, i) => (
            <div key={i} className="mb-2 grid items-end gap-2 sm:grid-cols-[1fr_auto_1fr_1fr_2fr_auto]">
              <Input type="date" aria-label="Date" value={s.date.slice(0, 10)} onChange={(e) => set('special_hours', f.special_hours.map((x, k) => (k === i ? { ...x, date: e.target.value } : x)))} />
              <Switch checked={!s.is_closed} onChange={(v) => set('special_hours', f.special_hours.map((x, k) => (k === i ? { ...x, is_closed: !v } : x)))} label={s.is_closed ? 'Closed' : 'Open'} />
              <Input type="time" aria-label="Opens" disabled={s.is_closed} value={s.opens_at?.slice(0, 5) ?? ''} onChange={(e) => set('special_hours', f.special_hours.map((x, k) => (k === i ? { ...x, opens_at: e.target.value } : x)))} />
              <Input type="time" aria-label="Closes" disabled={s.is_closed} value={s.closes_at?.slice(0, 5) ?? ''} onChange={(e) => set('special_hours', f.special_hours.map((x, k) => (k === i ? { ...x, closes_at: e.target.value } : x)))} />
              <Input placeholder="Note (e.g. Eid)" aria-label="Note" value={s.note ?? ''} onChange={(e) => set('special_hours', f.special_hours.map((x, k) => (k === i ? { ...x, note: e.target.value } : x)))} />
              <Button variant="ghost" icon="x" aria-label="Remove" onClick={() => set('special_hours', f.special_hours.filter((_, k) => k !== i))} />
            </div>
          ))}
          <Button variant="outline" icon="plus" onClick={() => set('special_hours', [...f.special_hours, { date: new Date().toISOString().slice(0, 10), opens_at: null, closes_at: null, is_closed: true, note: '' }])}>Add special day</Button>
        </Panel>
      )}

      {tab === 'zones' && (
        <Panel actions={<Button loading={busy} onClick={saveZones}>Save zones</Button>}>
          <p className="mb-3 text-sm text-muted">Zones are distance rings around the restaurant (uses its latitude/longitude). Customers without coordinates pick a zone at checkout.</p>
          {f.delivery_zones.map((z, i) => {
            const upd = (patch: Partial<Zone>) => set('delivery_zones', f.delivery_zones.map((x, k) => (k === i ? { ...x, ...patch } : x)));
            return (
              <div key={z.id ?? `n${i}`} className="mb-3 grid items-end gap-2 rounded-xl bg-surface-2 p-3 md:grid-cols-[2fr_repeat(5,1fr)_auto]">
                <Input label="Name" value={z.name} onChange={(e) => upd({ name: e.target.value })} />
                <MoneyInput label="Fee" value={z.fee} onChange={(v) => upd({ fee: v ?? 0 })} />
                <MoneyInput label="Min order" value={z.min_order_amount} onChange={(v) => upd({ min_order_amount: v ?? 0 })} />
                <MoneyInput label="Free over" value={z.free_delivery_over} allowEmpty onChange={(v) => upd({ free_delivery_over: v })} />
                <Input label="Up to km" type="number" step="0.1" value={z.max_distance_km ?? ''} onChange={(e) => upd({ max_distance_km: e.target.value ? Number(e.target.value) : null })} />
                <Input label="+ minutes" type="number" min={0} value={z.extra_minutes} onChange={(e) => upd({ extra_minutes: Number(e.target.value) })} />
                <div className="flex gap-2"><Switch checked={z.is_active} onChange={(v) => upd({ is_active: v })} label="" /><Button variant="ghost" icon="x" aria-label="Remove" onClick={() => set('delivery_zones', f.delivery_zones.filter((_, k) => k !== i))} /></div>
              </div>
            );
          })}
          <Button variant="outline" icon="plus" onClick={() => set('delivery_zones', [...f.delivery_zones, { name: 'New zone', fee: 300, min_order_amount: 0, free_delivery_over: null, max_distance_km: 5, extra_minutes: 0, is_active: true }])}>Add zone</Button>
        </Panel>
      )}

      {tab === 'tables' && <Tables data={f} onChange={(tables) => set('tables', tables)} />}
    </div>
  );
}

function Tables({ data, onChange }: { data: SettingsData; onChange: (t: Table[]) => void }) {
  const [number, setNumber] = useState('');
  const base = (data.frontend_url || window.location.origin).replace(/\/$/, '');
  const qrSvg = (url: string) => {
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  };
  const add = async () => {
    try { const t = await api.post<Table>('/admin/settings/tables', { number }); onChange([...data.tables, t]); setNumber(''); } catch (e) { toast.error(Object.values((e as ApiError).errors)[0]?.[0] ?? (e as ApiError).message); }
  };
  const print = (t: Table) => {
    const w = window.open('', '_blank', 'width=420,height=560');
    if (!w) return;
    w.document.write(`<html><head><title>Table ${t.number}</title><style>body{font-family:system-ui;text-align:center;padding:24px}svg{width:280px;height:280px}h1{font-size:40px;margin:8px 0}</style></head><body><h2>${data.name}</h2>${qrSvg(`${base}/t/${t.qr_token}`)}<h1>Table ${t.number}</h1><p>Scan to order</p><script>print()</script></body></html>`);
    w.document.close();
  };
  return (
    <Panel title="Dine-in tables" actions={<div className="flex gap-2"><Input placeholder="Table no." aria-label="Table number" value={number} onChange={(e) => setNumber(e.target.value)} className="!w-28" /><Button icon="plus" disabled={!number} onClick={add}>Add</Button></div>}>
      {!data.dine_in_enabled && <p className="mb-3 text-sm text-warning">Dine-in is turned off in Ordering settings — scanning a QR code will open the menu without table ordering.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {data.tables.map((t) => (
          <div key={t.id} className="rounded-2xl border border-line bg-surface p-3 text-center">
            <div className="mx-auto size-32 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qrSvg(`${base}/t/${t.qr_token}`) }} />
            <p className="mt-2 font-black">Table {t.number}</p>
            <p className="text-xs text-muted">{t.label}</p>
            {!t.is_active && <Badge tone="danger">Inactive</Badge>}
            <div className="mt-2 flex justify-center gap-1">
              <Button size="sm" variant="ghost" icon="printer" onClick={() => print(t)}>Print</Button>
              <Button size="sm" variant="ghost" onClick={() => api.patch<Table>(`/admin/settings/tables/${t.id}`, { regenerate: true }).then((u) => onChange(data.tables.map((x) => (x.id === t.id ? u : x))))}>New code</Button>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}
