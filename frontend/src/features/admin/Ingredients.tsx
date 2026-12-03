import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Badge, Button, Checkbox, cn, Drawer, Input, Modal, Select, Switch, Tabs, useDebounced } from '@/components/ui';
import { FoodStack } from '@/food/FoodStack';
import { useApi } from '@/hooks/useApi';
import { api, ApiError } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/money';
import { useAuth } from '@/store/auth';
import { useCurrency } from '@/store/restaurant';
import { toast } from '@/store/toast';
import type { AnimationConfig, AnimationPreset, Shape, Visual } from '@/types/api';
import { MoneyInput, PageHeader, Table, TrInput, type Tr } from './ui';

export interface AdminIngredient {
  id: number; slug: string; name: { en: string; ar?: string }; description: Tr; kind: string; price: number; calories: number;
  protein_g: number; carbs_g: number; fat_g: number; visual: Visual | null; animation: AnimationConfig | null; dietary: string[] | null;
  is_available: boolean; track_stock: boolean; stock_quantity: number; low_stock_threshold: number; low_stock: boolean; allergen_ids: number[]; image_path: string | null;
}
interface Meta { items: AdminIngredient[]; allergens: { id: number; code: string; name: string }[]; kinds: string[]; shapes: Shape[]; animations: AnimationPreset[] }

const NEW: Partial<AdminIngredient> = {
  name: { en: '', ar: '' }, kind: 'vegetable', price: 0, calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, dietary: [], is_available: true,
  track_stock: false, low_stock_threshold: 10, allergen_ids: [], visual: { shape: 'generic', color: '#7CB342', accent: '#4E7D23', height: 8 }, animation: { preset: 'drop', duration: 0.55, intensity: 1 },
};

export default function Ingredients() {
  const currency = useCurrency();
  const can = useAuth((s) => s.can);
  const [params] = useSearchParams();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [stock, setStock] = useState(params.get('stock') ?? '');
  const query = useDebounced(q, 250);
  const { data, reload } = useApi((s) => api.get<Meta>('/admin/ingredients', { q: query, kind, stock }, s), [query, kind, stock]);
  const [editing, setEditing] = useState<Partial<AdminIngredient> | null>(null);
  const [stockFor, setStockFor] = useState<AdminIngredient | null>(null);

  const quickToggle = async (i: AdminIngredient) => {
    try { await api.patch(`/admin/ingredients/${i.id}`, { is_available: !i.is_available }); void reload(); toast.success(i.is_available ? 'Marked unavailable — hidden in builder' : 'Available again'); } catch (e) { toast.error((e as ApiError).message); }
  };

  return (
    <div>
      <PageHeader title="Ingredients & stock" subtitle="Prices, nutrition, allergens, visuals and inventory" actions={can('catalog.manage') && <Button icon="plus" onClick={() => setEditing({ ...NEW })}>New ingredient</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="w-64"><Input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" /></div>
        <Select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind" className="!w-40"><option value="">All kinds</option>{data?.kinds.map((k) => <option key={k}>{k}</option>)}</Select>
        <Tabs value={stock || 'all'} onChange={(v) => setStock(v === 'all' ? '' : v)} items={[{ value: 'all', label: 'All' }, { value: 'low', label: 'Low stock' }, { value: 'out', label: 'Unavailable' }]} />
      </div>
      <Table head={['Ingredient', 'Kind', 'Price', 'kcal', 'Stock', 'Available', '']} empty={!data?.items.length}>
        {data?.items.map((i) => (
          <tr key={i.id} className="hover:bg-surface-2/60">
            <td className="px-4 py-2"><button className="flex items-center gap-3 text-start font-semibold hover:text-brand" onClick={() => setEditing(i)}>
              <span className="size-5 rounded-full border border-line" style={{ background: i.visual?.color }} />{i.name.en}<span className="text-xs font-normal text-muted" dir="rtl">{i.name.ar}</span></button></td>
            <td className="px-4 py-2 capitalize text-muted">{i.kind}</td>
            <td className="px-4 py-2 tabular">{formatMoney(i.price, currency)}</td>
            <td className="px-4 py-2 tabular text-muted">{i.calories}</td>
            <td className="px-4 py-2">{i.track_stock ? <Badge tone={i.stock_quantity <= 0 ? 'danger' : i.low_stock ? 'warning' : 'success'}>{i.stock_quantity} portions</Badge> : <span className="text-xs text-muted">Not tracked</span>}</td>
            <td className="px-4 py-2"><Switch checked={i.is_available} onChange={() => quickToggle(i)} label={i.is_available ? 'Yes' : 'No'} /></td>
            <td className="px-4 py-2 text-end">{can('inventory.manage') && <Button size="sm" variant="outline" onClick={() => setStockFor(i)}>Stock</Button>}</td>
          </tr>
        ))}
      </Table>
      {editing && data && <IngredientDrawer key={editing.id ?? 'new'} initial={editing} meta={data} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(); }} />}
      {stockFor && <StockModal ingredient={stockFor} onClose={() => setStockFor(null)} onSaved={() => { setStockFor(null); void reload(); }} />}
    </div>
  );
}

function Slider({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  return (
    <label className="block text-sm">
      <span className="flex justify-between"><span>{label}</span><span className="tabular text-muted">{value}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--brand)]" />
    </label>
  );
}

function IngredientDrawer({ initial, meta, onClose, onSaved }: { initial: Partial<AdminIngredient>; meta: Meta; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Partial<AdminIngredient>>(initial);
  const [tab, setTab] = useState<'details' | 'visual'>('details');
  const [replay, setReplay] = useState(0);
  const [busy, setBusy] = useState(false);
  const v: Visual = { shape: 'generic', ...(f.visual ?? {}) } as Visual;
  const a: AnimationConfig = { preset: 'drop', ...(f.animation ?? {}) };
  const setV = (patch: Partial<Visual>) => setF((x) => ({ ...x, visual: { ...v, ...patch } }));
  const setA = (patch: Partial<AnimationConfig>) => setF((x) => ({ ...x, animation: { ...a, ...patch } }));

  // Preview: the ingredient between a bun and a patty, re-mounted on "Play" to show its entry.
  const previewLayers = useMemo(() => [
    { id: 'base', name: 'Bun', quantity: 1, visual: { shape: 'bun', color: '#E9A23B', accent: '#B86B1C', height: 22 } as Visual },
    { id: 'patty', name: 'Patty', quantity: 1, visual: { shape: 'patty', color: '#6B3A24', accent: '#3F2114', height: 18, width: 96 } as Visual },
    { id: `ing-${replay}`, name: f.name?.en || 'Ingredient', quantity: 1, visual: v, animation: a },
  ], [v, a, replay, f.name?.en]);
  const [mounted, setMounted] = useState(true);
  useEffect(() => { setMounted(false); const id = window.setTimeout(() => setMounted(true), 60); return () => window.clearTimeout(id); }, [replay]);

  const save = async () => {
    setBusy(true);
    const body = { ...f };
    delete (body as Partial<AdminIngredient>).stock_quantity;
    delete (body as Partial<AdminIngredient>).low_stock;
    try {
      if (f.id) await api.patch(`/admin/ingredients/${f.id}`, body);
      else await api.post('/admin/ingredients', body);
      toast.success('Saved — the builder reflects it immediately');
      onSaved();
    } catch (e) {
      const err = e as ApiError;
      toast.error(Object.values(err.errors)[0]?.[0] ?? err.message);
    } finally { setBusy(false); }
  };

  return (
    <Drawer open onClose={onClose} title={f.id ? f.name?.en ?? 'Ingredient' : 'New ingredient'} footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></div>}>
      <Tabs value={tab} onChange={setTab} className="mb-4" items={[{ value: 'details', label: 'Details' }, { value: 'visual', label: 'Visual & animation' }]} />
      {tab === 'details' ? (
        <div className="space-y-4">
          <TrInput label="Name" value={f.name} onChange={(n) => setF({ ...f, name: n })} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{meta.kinds.map((k) => <option key={k}>{k}</option>)}</Select>
            <MoneyInput label="Price per extra portion" value={f.price} onChange={(p) => setF({ ...f, price: p ?? 0 })} />
            <Input label="Calories" type="number" min={0} value={f.calories} onChange={(e) => setF({ ...f, calories: Number(e.target.value) })} />
            <Input label="Protein (g)" type="number" min={0} step="0.1" value={f.protein_g} onChange={(e) => setF({ ...f, protein_g: Number(e.target.value) })} />
            <Input label="Carbs (g)" type="number" min={0} step="0.1" value={f.carbs_g} onChange={(e) => setF({ ...f, carbs_g: Number(e.target.value) })} />
            <Input label="Fat (g)" type="number" min={0} step="0.1" value={f.fat_g} onChange={(e) => setF({ ...f, fat_g: Number(e.target.value) })} />
          </div>
          <fieldset><legend className="mb-2 text-sm font-medium">Allergens</legend>
            <div className="grid grid-cols-2 gap-2">{meta.allergens.map((al) => <Checkbox key={al.id} checked={f.allergen_ids?.includes(al.id) ?? false} onChange={(c) => setF({ ...f, allergen_ids: c ? [...(f.allergen_ids ?? []), al.id] : (f.allergen_ids ?? []).filter((x) => x !== al.id) })} label={al.name} />)}</div>
          </fieldset>
          <fieldset><legend className="mb-2 text-sm font-medium">Dietary</legend>
            <div className="flex flex-wrap gap-3">{['vegetarian', 'vegan', 'halal', 'spicy', 'gluten_free'].map((d) => <Checkbox key={d} checked={f.dietary?.includes(d) ?? false} onChange={(c) => setF({ ...f, dietary: c ? [...(f.dietary ?? []), d] : (f.dietary ?? []).filter((x) => x !== d) })} label={d.replace('_', ' ')} />)}</div>
          </fieldset>
          <div className="space-y-3 rounded-2xl bg-surface-2 p-4">
            <Switch checked={!!f.is_available} onChange={(c) => setF({ ...f, is_available: c })} label="Available to order" />
            <Switch checked={!!f.track_stock} onChange={(c) => setF({ ...f, track_stock: c })} label="Track stock (portions)" />
            {f.track_stock && <Input label="Low-stock alert at" type="number" min={0} value={f.low_stock_threshold} onChange={(e) => setF({ ...f, low_stock_threshold: Number(e.target.value) })} />}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl bg-surface-2 py-4">{mounted && <FoodStack layers={previewLayers} size="sm" interactive />}</div>
          <div className="grid grid-cols-2 gap-3">
            <Select label="Shape" value={v.shape} onChange={(e) => setV({ shape: e.target.value as Shape })}>{meta.shapes.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}</Select>
            <Select label="Pattern" value={v.pattern ?? 'none'} onChange={(e) => setV({ pattern: e.target.value as Visual['pattern'] })}><option value="none">None</option><option value="seeds">Seeds</option><option value="grill">Grill</option><option value="dots">Dots</option></Select>
            <label className="text-sm">Colour<input type="color" className="mt-1 block h-10 w-full rounded-xl border border-line" value={v.color ?? '#cccccc'} onChange={(e) => setV({ color: e.target.value })} /></label>
            <label className="text-sm">Edge colour<input type="color" className="mt-1 block h-10 w-full rounded-xl border border-line" value={v.accent ?? '#999999'} onChange={(e) => setV({ accent: e.target.value })} /></label>
          </div>
          <Slider label="Thickness" value={v.height ?? 10} min={2} max={60} onChange={(x) => setV({ height: x })} />
          <Slider label="Width %" value={v.width ?? 100} min={40} max={120} onChange={(x) => setV({ width: x })} />
          <Slider label="Scale" value={v.scale ?? 1} min={0.5} max={1.5} step={0.05} onChange={(x) => setV({ scale: x })} />
          <Slider label="Rotation°" value={v.rotation ?? 0} min={-30} max={30} onChange={(x) => setV({ rotation: x })} />
          <Slider label="Offset X" value={v.offset_x ?? 0} min={-40} max={40} onChange={(x) => setV({ offset_x: x })} />
          <Slider label="Overlap (tucks under layer above)" value={v.overlap ?? 0} min={0} max={30} onChange={(x) => setV({ overlap: x })} />
          <Slider label="Shadow" value={v.shadow ?? 0} min={0} max={1} step={0.05} onChange={(x) => setV({ shadow: x })} />
          <div className="rounded-2xl border border-line p-4">
            <div className="grid grid-cols-2 gap-3">
              <Select label="Entry animation" value={a.preset} onChange={(e) => { setA({ preset: e.target.value as AnimationPreset }); setReplay((r) => r + 1); }}>{meta.animations.map((x) => <option key={x}>{x}</option>)}</Select>
              <div className="flex items-end"><Button variant="outline" icon="sparkles" onClick={() => setReplay((r) => r + 1)}>Play</Button></div>
            </div>
            <Slider label="Intensity" value={a.intensity ?? 1} min={0} max={2} step={0.1} onChange={(x) => setA({ intensity: x })} />
            <Slider label="Delay (s)" value={a.delay ?? 0} min={0} max={1} step={0.05} onChange={(x) => setA({ delay: x })} />
          </div>
        </div>
      )}
    </Drawer>
  );
}

function StockModal({ ingredient, onClose, onSaved }: { ingredient: AdminIngredient; onClose: () => void; onSaved: () => void }) {
  const [mode, setMode] = useState<'add' | 'remove' | 'set'>('add');
  const [qty, setQty] = useState(0);
  const [reason, setReason] = useState('restock');
  const [note, setNote] = useState('');
  const history = useApi((s) => api.get<{ id: number; change: number; balance_after: number; reason: string; note: string | null; order_id: number | null; user: string | null; at: string }[]>(`/admin/ingredients/${ingredient.id}/movements`, undefined, s), [ingredient.id]);
  const save = async () => {
    try { await api.post(`/admin/ingredients/${ingredient.id}/stock`, { mode, quantity: qty, reason, note: note || null }); toast.success('Stock updated'); onSaved(); } catch (e) { toast.error((e as ApiError).message); }
  };
  return (
    <Modal open onClose={onClose} title={`Stock · ${ingredient.name.en}`} size="lg" footer={<Button onClick={save}>Save</Button>}>
      <p className="mb-3 text-sm">Current: <b>{ingredient.track_stock ? `${ingredient.stock_quantity} portions` : 'not tracked (saving will start tracking)'}</b></p>
      <div className="grid gap-3 sm:grid-cols-4">
        <Select label="Action" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="add">Add</option><option value="remove">Remove</option><option value="set">Set to</option></Select>
        <Input label="Portions" type="number" min={0} value={qty} onChange={(e) => setQty(Number(e.target.value))} />
        <Select label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}><option value="restock">Restock</option><option value="adjustment">Count correction</option><option value="waste">Waste</option></Select>
        <Input label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <h3 className="mb-2 mt-6 text-sm font-bold">History</h3>
      <ul className="max-h-64 divide-y divide-line overflow-y-auto text-sm">
        {history.data?.map((m) => (
          <li key={m.id} className="flex items-center justify-between py-2">
            <span><b className={cn('tabular', m.change < 0 ? 'text-danger' : 'text-success')}>{m.change > 0 ? '+' : ''}{m.change}</b> <span className="capitalize text-muted">{m.reason}{m.order_id ? ` · order ${m.order_id}` : ''}{m.note ? ` · ${m.note}` : ''}{m.user ? ` · ${m.user}` : ''}</span></span>
            <span className="text-xs text-muted">{formatDateTime(m.at)} → {m.balance_after}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
