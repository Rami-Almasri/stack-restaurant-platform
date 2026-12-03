import { Reorder } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { resolve } from '@/builder/engine';
import { Badge, Button, Checkbox, cn, ConfirmDialog, ErrorState, Icon, IconButton, Input, Select, Skeleton, Switch, Tabs } from '@/components/ui';
import { FoodBuilder } from '@/features/builder/FoodBuilder';
import { FoodStack, toVisualLayers } from '@/food/FoodStack';
import { useApi } from '@/hooks/useApi';
import { api, ApiError } from '@/lib/api';
import { useCurrency } from '@/store/restaurant';
import { toast } from '@/store/toast';
import type { BuilderGroup, BuilderOption, BuilderProduct, Configuration, ImageSet, Visual } from '@/types/api';
import type { AdminIngredient } from './Ingredients';
import { MoneyInput, PageHeader, Panel, TrInput, type Tr } from './ui';

// ── Builder definition shape (mirrors ProductController::builderDefinition) ─────────────
interface DefOption {
  id?: number; key: string; ingredient_id: number | null; name: Tr; price: number | null; calories: number | null;
  is_default: boolean; default_quantity: number; min_quantity: number; max_quantity: number; is_removable: boolean;
  is_reorderable: boolean; layer_order: number; portions_per_unit: number; visual_override: Partial<Visual> | null; is_active: boolean;
}
interface DefGroup { id?: number; name: Tr; description: Tr; step: string; selection: 'single' | 'multiple'; min_select: number; max_select: number | null; free_selections: number; options: DefOption[] }
interface DefRule { type: 'excludes' | 'requires'; option_key: string; target_key: string; message: Tr }
interface DefPreset { name: Tr; description: Tr; is_chef_pick: boolean; options: { key: string; qty: number }[]; layers: string[] }
interface Definition { groups: DefGroup[]; rules: DefRule[]; presets: DefPreset[] }

interface ProductForm {
  id?: number; name: Tr; slug?: string; description: Tr; short_description: Tr; category_id: number | ''; type: 'item' | 'combo'; builder_template: string;
  base_price: number; compare_at_price: number | null; base_calories: number; prep_time_minutes: number; is_customizable: boolean; is_active: boolean;
  is_featured: boolean; is_popular: boolean; is_new: boolean; dietary: string[]; published_at: string | null; unpublished_at: string | null;
  available_from: string | null; available_until: string | null; available_days: number[] | null; seo: { title?: string; description?: string } | null;
  image_path: string | null; image?: ImageSet | null; config_version?: number;
}
interface ProductResponse extends ProductForm { builder: Definition; recommendation_ids: number[] }

const STEPS = ['base', 'size', 'protein', 'cheese', 'toppings', 'sauce', 'extras', 'preparation', 'drink', 'side'];
const TEMPLATES = ['burger', 'sandwich', 'wrap', 'pizza', 'salad', 'drink', 'dessert', 'side', 'none'];
const DIETS = ['vegetarian', 'vegan', 'halal', 'spicy', 'gluten_free'];
const LAYOUT: Record<string, BuilderProduct['layout']> = { burger: 'stack', sandwich: 'stack', wrap: 'wrap', pizza: 'radial', salad: 'bowl', drink: 'cup', dessert: 'plate', side: 'plate', none: 'plate' };
let tmpSeq = 0;
const tmpKey = () => `new-${Date.now()}-${tmpSeq++}`;

const emptyForm: ProductForm = {
  name: { en: '', ar: '' }, description: { en: '', ar: '' }, short_description: { en: '', ar: '' }, category_id: '', type: 'item', builder_template: 'burger',
  base_price: 0, compare_at_price: null, base_calories: 0, prep_time_minutes: 8, is_customizable: true, is_active: false, is_featured: false, is_popular: false,
  is_new: true, dietary: [], published_at: null, unpublished_at: null, available_from: null, available_until: null, available_days: null, seo: null, image_path: null,
};

/**
 * Turn the editable definition into an engine product so the preview (and chef-build composer)
 * use exactly the customer-facing logic. New options get negative temporary ids.
 */
function toPreview(form: ProductForm, def: Definition, ingredients: AdminIngredient[]): { product: BuilderProduct; idToKey: Map<number, string>; keyToId: Map<string, number> } {
  const byId = new Map(ingredients.map((i) => [i.id, i]));
  const idToKey = new Map<number, string>();
  const keyToId = new Map<string, number>();
  let neg = -1;
  const groups: BuilderGroup[] = def.groups.map((g, gi) => ({
    id: g.id ?? -1000 - gi, name: g.name?.en || 'Group', description: null, step: g.step as BuilderGroup['step'], selection: g.selection,
    min_select: g.min_select, max_select: g.selection === 'single' ? 1 : g.max_select, free_selections: g.free_selections, required: g.min_select > 0,
    options: g.options.filter((o) => o.is_active).map((o): BuilderOption => {
      const id = o.id ?? neg--;
      idToKey.set(id, o.key);
      keyToId.set(o.key, id);
      const ing = o.ingredient_id ? byId.get(o.ingredient_id) : undefined;
      const available = !ing || (ing.is_available && (!ing.track_stock || ing.stock_quantity >= o.portions_per_unit));
      return {
        id, ingredient_id: o.ingredient_id, name: o.name?.en || ing?.name.en || 'Option', description: null, kind: ing?.kind ?? null,
        price: o.price ?? ing?.price ?? 0, calories: o.calories ?? ing?.calories ?? 0, protein_g: ing?.protein_g ?? 0, carbs_g: ing?.carbs_g ?? 0, fat_g: ing?.fat_g ?? 0,
        is_default: o.is_default, default_quantity: o.is_default ? Math.max(1, o.default_quantity) : 0, min_quantity: o.min_quantity, max_quantity: o.max_quantity,
        is_removable: o.is_removable, is_reorderable: o.is_reorderable, layer_order: o.layer_order, portions_per_unit: o.portions_per_unit, available, low_stock: false,
        allergens: [], dietary: [], visual: ing?.visual ? { ...ing.visual, ...(o.visual_override ?? {}) } as Visual : null, animation: ing?.animation ?? null, image: null,
      };
    }),
  }));
  const options = groups.flatMap((g) => g.options).filter((o) => o.is_default && o.default_quantity > 0).map((o) => ({ id: o.id, qty: o.default_quantity }));
  const product: BuilderProduct = {
    id: form.id ?? 0, slug: form.slug ?? 'preview', name: form.name?.en || 'Preview', description: null, type: form.type, template: form.builder_template as BuilderProduct['template'],
    layout: LAYOUT[form.builder_template] ?? 'stack', is_customizable: form.is_customizable, base_price: form.base_price, compare_at_price: form.compare_at_price,
    base_calories: form.base_calories, config_version: 0, available: true, image: null, groups,
    rules: def.rules.filter((r) => keyToId.has(r.option_key) && keyToId.has(r.target_key)).map((r) => ({ type: r.type, option_id: keyToId.get(r.option_key)!, target_option_id: keyToId.get(r.target_key)!, message: r.message?.en || null })),
    presets: [], slots: [], default_configuration: { options },
  };
  return { product, idToKey, keyToId };
}

export default function ProductEditor() {
  const { id } = useParams();
  const isNew = id === 'new';
  const navigate = useNavigate();
  const currency = useCurrency();
  const [tab, setTab] = useState<'details' | 'builder' | 'visual' | 'rules' | 'presets'>('details');
  const remote = useApi((s) => api.get<ProductResponse>(`/admin/products/${id}`, undefined, s), [id], !isNew);
  const ingredientsApi = useApi((s) => api.get<{ items: AdminIngredient[] }>('/admin/ingredients', undefined, s), []);
  const categories = useApi((s) => api.get<{ id: number; name: Tr }[]>('/admin/categories', undefined, s), []);
  const allProducts = useApi(() => api.page<{ id: number; name: Tr }[]>('/admin/products', { per_page: 100 }), []);
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [def, setDef] = useState<Definition>({ groups: [], rules: [], presets: [] });
  const [recs, setRecs] = useState<number[]>([]);
  const [dirtyDef, setDirtyDef] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [presetDraft, setPresetDraft] = useState<Configuration | null>(null);
  const ingredients = useMemo(() => ingredientsApi.data?.items ?? [], [ingredientsApi.data]);

  useEffect(() => {
    if (remote.data) {
      const { builder, recommendation_ids, ...rest } = remote.data;
      setForm({ ...emptyForm, ...rest });
      setDef(builder);
      setRecs(recommendation_ids);
      setDirtyDef(false);
    }
  }, [remote.data]);

  const preview = useMemo(() => toPreview(form, def, ingredients), [form, def, ingredients]);
  const resolved = useMemo(() => resolve(preview.product, preview.product.default_configuration), [preview]);

  if (remote.error) return <ErrorState message={remote.error.message} onRetry={remote.reload} />;
  if (!isNew && !remote.data) return <Skeleton className="h-96" />;

  const set = <K extends keyof ProductForm>(k: K, v: ProductForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const editDef = (fn: (d: Definition) => Definition) => { setDef((d) => fn(structuredClone(d))); setDirtyDef(true); };

  const saveDetails = async () => {
    setSaving(true);
    const body = { ...form, category_id: form.category_id || undefined, recommendation_ids: recs, available_from: form.available_from?.slice(0, 5) || null, available_until: form.available_until?.slice(0, 5) || null };
    delete (body as Partial<ProductForm>).image;
    try {
      if (isNew) {
        const created = await api.post<{ id: number }>('/admin/products', body);
        toast.success('Product created');
        navigate(`/admin/products/${created.id}`, { replace: true });
      } else {
        await api.patch(`/admin/products/${id}`, body);
        toast.success('Saved — customers see the change immediately');
        void remote.reload();
      }
    } catch (e) { toast.error((e as ApiError).message); } finally { setSaving(false); }
  };

  const saveBuilder = async () => {
    setSaving(true);
    try {
      await api.put(`/admin/products/${id}/builder`, { is_customizable: form.is_customizable, ...def });
      toast.success('Builder saved');
      setDirtyDef(false);
      void remote.reload();
    } catch (e) {
      const err = e as ApiError;
      toast.error(Object.values(err.errors)[0]?.[0] ?? err.message);
    } finally { setSaving(false); }
  };

  const upload = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('folder', 'products');
    try {
      const r = await api.post<{ path: string; image: ImageSet }>('/admin/uploads', fd);
      setForm((f) => ({ ...f, image_path: r.path, image: r.image }));
    } catch (e) { toast.error((e as ApiError).message); }
  };

  const optionLabel = (key: string) => {
    for (const g of def.groups) for (const o of g.options) if (o.key === key) return o.name?.en || ingredients.find((i) => i.id === o.ingredient_id)?.name.en || key;
    return key;
  };
  const allOptionKeys = def.groups.flatMap((g) => g.options.map((o) => o.key));
  const layered = def.groups.flatMap((g) => g.options).filter((o) => o.ingredient_id && ingredients.find((i) => i.id === o.ingredient_id)?.visual).sort((a, b) => a.layer_order - b.layer_order);

  return (
    <div>
      <PageHeader title={isNew ? 'New product' : form.name?.en || 'Product'} subtitle={isNew ? undefined : `Builder version ${form.config_version}`} actions={<>
        <Button variant="ghost" onClick={() => navigate('/admin/products')}>← Products</Button>
        {!isNew && <Button variant="ghost" icon="trash" onClick={() => setConfirmDelete(true)}>Delete</Button>}
        {tab === 'details' ? <Button loading={saving} onClick={saveDetails}>Save details</Button> : !isNew && <Button loading={saving} disabled={!dirtyDef} onClick={saveBuilder}>{dirtyDef ? 'Save builder' : 'Builder saved'}</Button>}
      </>} />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="min-w-0">
          <Tabs value={tab} onChange={setTab} className="mb-4" items={[{ value: 'details', label: 'Details' }, ...(!isNew ? [{ value: 'builder' as const, label: 'Builder steps' }, { value: 'visual' as const, label: 'Layers & visual' }, { value: 'rules' as const, label: 'Rules' }, { value: 'presets' as const, label: "Chef's builds" }] : [])]} />

          {tab === 'details' && (
            <div className="space-y-6">
              <Panel title="Basics">
                <div className="space-y-4">
                  <TrInput label="Name" value={form.name} onChange={(v) => set('name', v)} />
                  <TrInput label="Short description (cards)" value={form.short_description} onChange={(v) => set('short_description', v)} />
                  <TrInput label="Description" value={form.description} onChange={(v) => set('description', v)} textarea />
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Select label="Category" value={form.category_id} onChange={(e) => set('category_id', Number(e.target.value) || '')}><option value="">Choose…</option>{categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name?.en}</option>)}</Select>
                    <Select label="Builder template" value={form.builder_template} onChange={(e) => set('builder_template', e.target.value)}>{TEMPLATES.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
                    <Select label="Type" value={form.type} onChange={(e) => set('type', e.target.value as 'item' | 'combo')}><option value="item">Single item</option><option value="combo">Combo / meal</option></Select>
                  </div>
                </div>
              </Panel>
              <Panel title="Price & preparation">
                <div className="grid gap-3 sm:grid-cols-4">
                  <MoneyInput label="Base price" value={form.base_price} onChange={(v) => set('base_price', v ?? 0)} />
                  <MoneyInput label="Compare-at price" value={form.compare_at_price} onChange={(v) => set('compare_at_price', v)} allowEmpty hint="Shown struck through" />
                  <Input label="Extra calories" type="number" min={0} value={form.base_calories} onChange={(e) => set('base_calories', Number(e.target.value))} hint="Beyond ingredients" />
                  <Input label="Prep time (min)" type="number" min={1} value={form.prep_time_minutes} onChange={(e) => set('prep_time_minutes', Number(e.target.value))} />
                </div>
              </Panel>
              <Panel title="Visibility & availability">
                <div className="flex flex-wrap gap-6">
                  <Switch checked={form.is_active} onChange={(v) => set('is_active', v)} label="Published" />
                  <Switch checked={form.is_customizable} onChange={(v) => set('is_customizable', v)} label="Customisable (builder)" />
                  <Switch checked={form.is_featured} onChange={(v) => set('is_featured', v)} label="Featured" />
                  <Switch checked={form.is_popular} onChange={(v) => set('is_popular', v)} label="Popular badge" />
                  <Switch checked={form.is_new} onChange={(v) => set('is_new', v)} label="New badge" />
                </div>
                <div className="mt-4 flex flex-wrap gap-3">{DIETS.map((d) => <Checkbox key={d} checked={form.dietary.includes(d)} onChange={(v) => set('dietary', v ? [...form.dietary, d] : form.dietary.filter((x) => x !== d))} label={d.replace('_', ' ')} />)}</div>
                <div className="mt-4 grid gap-3 sm:grid-cols-4">
                  <Input label="Publish from" type="datetime-local" value={form.published_at?.slice(0, 16) ?? ''} onChange={(e) => set('published_at', e.target.value || null)} />
                  <Input label="Publish until" type="datetime-local" value={form.unpublished_at?.slice(0, 16) ?? ''} onChange={(e) => set('unpublished_at', e.target.value || null)} />
                  <Input label="Daily from" type="time" value={form.available_from?.slice(0, 5) ?? ''} onChange={(e) => set('available_from', e.target.value || null)} hint="e.g. breakfast 07:00" />
                  <Input label="Daily until" type="time" value={form.available_until?.slice(0, 5) ?? ''} onChange={(e) => set('available_until', e.target.value || null)} />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => {
                    const days = form.available_days ?? [];
                    return <button key={d} type="button" onClick={() => set('available_days', days.includes(i) ? (days.filter((x) => x !== i).length ? days.filter((x) => x !== i) : null) : [...days, i])}
                      className={cn('rounded-full border px-3 py-1 text-sm', days.includes(i) ? 'border-ink bg-ink text-bg' : 'border-line')}>{d}</button>;
                  })}
                  <span className="self-center text-xs text-muted">{form.available_days ? 'Only on selected days' : 'Every day'}</span>
                </div>
              </Panel>
              <Panel title="Image & SEO">
                <div className="flex flex-wrap items-center gap-4">
                  {form.image ? <img src={form.image.src} alt="" className="h-24 w-24 rounded-xl object-cover" /> : <div className="grid h-24 w-24 place-items-center rounded-xl bg-surface-2 text-xs text-muted">Uses visual</div>}
                  <label className="cursor-pointer rounded-xl border border-line px-4 py-2 text-sm font-semibold hover:border-ink">Upload image<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label>
                  {form.image_path && <Button size="sm" variant="ghost" onClick={() => setForm({ ...form, image_path: null, image: null })}>Remove</Button>}
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <Input label="SEO title" maxLength={70} value={form.seo?.title ?? ''} onChange={(e) => set('seo', { ...form.seo, title: e.target.value })} />
                  <Input label="URL slug" value={form.slug ?? ''} onChange={(e) => set('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} />
                  <div className="sm:col-span-2"><Input label="SEO description" maxLength={170} value={form.seo?.description ?? ''} onChange={(e) => set('seo', { ...form.seo, description: e.target.value })} /></div>
                </div>
              </Panel>
              <Panel title="Recommended with this (cross-sell)">
                <div className="flex flex-wrap gap-2">
                  {allProducts.data?.data.filter((p) => p.id !== form.id).map((p) => (
                    <button key={p.id} type="button" onClick={() => setRecs(recs.includes(p.id) ? recs.filter((x) => x !== p.id) : [...recs, p.id])}
                      className={cn('rounded-full border px-3 py-1 text-sm', recs.includes(p.id) ? 'border-brand bg-[color-mix(in_oklab,var(--brand)_10%,transparent)] font-semibold' : 'border-line')}>{p.name?.en}</button>
                  ))}
                </div>
              </Panel>
            </div>
          )}

          {tab === 'builder' && (
            <div className="space-y-4">
              {def.groups.map((g, gi) => (
                <Panel key={g.id ?? gi} actions={<div className="flex gap-1">
                  <IconButton icon="chevronDown" label="Move up" className="rotate-180" disabled={gi === 0} onClick={() => editDef((d) => { [d.groups[gi - 1], d.groups[gi]] = [d.groups[gi], d.groups[gi - 1]]; return d; })} />
                  <IconButton icon="chevronDown" label="Move down" disabled={gi === def.groups.length - 1} onClick={() => editDef((d) => { [d.groups[gi + 1], d.groups[gi]] = [d.groups[gi], d.groups[gi + 1]]; return d; })} />
                  <IconButton icon="trash" label="Remove step" onClick={() => editDef((d) => { d.groups.splice(gi, 1); return d; })} />
                </div>}>
                  <div className="grid gap-3 md:grid-cols-[2fr_repeat(5,1fr)]">
                    <TrInput label="Step name" value={g.name} onChange={(v) => editDef((d) => { d.groups[gi].name = v; return d; })} />
                    <Select label="Step" value={g.step} onChange={(e) => editDef((d) => { d.groups[gi].step = e.target.value; return d; })}>{STEPS.map((s) => <option key={s}>{s}</option>)}</Select>
                    <Select label="Selection" value={g.selection} onChange={(e) => editDef((d) => { d.groups[gi].selection = e.target.value as 'single' | 'multiple'; return d; })}><option value="single">Choose one</option><option value="multiple">Choose many</option></Select>
                    <Input label="Min" type="number" min={0} value={g.min_select} onChange={(e) => editDef((d) => { d.groups[gi].min_select = Number(e.target.value); return d; })} />
                    <Input label="Max" type="number" min={1} disabled={g.selection === 'single'} value={g.max_select ?? ''} onChange={(e) => editDef((d) => { d.groups[gi].max_select = e.target.value ? Number(e.target.value) : null; return d; })} />
                    <Input label="Free extras" type="number" min={0} value={g.free_selections} onChange={(e) => editDef((d) => { d.groups[gi].free_selections = Number(e.target.value); return d; })} />
                  </div>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[860px] text-sm">
                      <thead className="text-xs text-muted"><tr>{['Ingredient / choice', 'Price', 'kcal', 'Default', 'Def. qty', 'Max', 'Removable', 'Movable', 'Active', ''].map((h) => <th key={h} className="px-1 py-1 text-start font-semibold">{h}</th>)}</tr></thead>
                      <tbody>
                        {g.options.map((o, oi) => {
                          const ing = ingredients.find((i) => i.id === o.ingredient_id);
                          const upd = (fn: (x: DefOption) => void) => editDef((d) => { fn(d.groups[gi].options[oi]); return d; });
                          return (
                            <tr key={o.key} className="border-t border-line">
                              <td className="px-1 py-1.5">
                                <select aria-label="Ingredient" className="h-9 w-full rounded-lg border border-line bg-surface px-2" value={o.ingredient_id ?? ''} onChange={(e) => upd((x) => { x.ingredient_id = e.target.value ? Number(e.target.value) : null; })}>
                                  <option value="">— Plain choice (no ingredient) —</option>
                                  {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name.en} ({i.kind})</option>)}
                                </select>
                                {!o.ingredient_id && <input aria-label="Choice name" placeholder="Choice name (e.g. Large)" className="mt-1 h-8 w-full rounded-lg border border-line bg-surface px-2" value={o.name?.en ?? ''} onChange={(e) => upd((x) => { x.name = { en: e.target.value, ar: x.name?.ar ?? '' }; })} />}
                              </td>
                              <td className="w-24 px-1"><input aria-label="Price override" type="number" step="0.01" min="0" placeholder={ing ? (ing.price / 100).toFixed(2) : '0.00'} className="h-9 w-full rounded-lg border border-line bg-surface px-2" value={o.price === null ? '' : (o.price / 100).toString()} onChange={(e) => upd((x) => { x.price = e.target.value === '' ? null : Math.round(parseFloat(e.target.value) * 100); })} /></td>
                              <td className="w-20 px-1"><input aria-label="Calories override" type="number" min="0" placeholder={String(ing?.calories ?? 0)} className="h-9 w-full rounded-lg border border-line bg-surface px-2" value={o.calories ?? ''} onChange={(e) => upd((x) => { x.calories = e.target.value === '' ? null : Number(e.target.value); })} /></td>
                              <td className="px-1 text-center"><input aria-label="Default" type="checkbox" className="accent-[var(--brand)]" checked={o.is_default} onChange={(e) => upd((x) => { x.is_default = e.target.checked; x.default_quantity = e.target.checked ? Math.max(1, x.default_quantity) : 0; })} /></td>
                              <td className="w-16 px-1"><input aria-label="Default quantity" type="number" min="0" disabled={!o.is_default} className="h-9 w-full rounded-lg border border-line bg-surface px-2" value={o.default_quantity} onChange={(e) => upd((x) => { x.default_quantity = Number(e.target.value); })} /></td>
                              <td className="w-16 px-1"><input aria-label="Max quantity" type="number" min="1" className="h-9 w-full rounded-lg border border-line bg-surface px-2" value={o.max_quantity} onChange={(e) => upd((x) => { x.max_quantity = Math.max(1, Number(e.target.value)); })} /></td>
                              <td className="px-1 text-center"><input aria-label="Removable" type="checkbox" className="accent-[var(--brand)]" checked={o.is_removable} onChange={(e) => upd((x) => { x.is_removable = e.target.checked; })} /></td>
                              <td className="px-1 text-center"><input aria-label="Reorderable" type="checkbox" className="accent-[var(--brand)]" checked={o.is_reorderable} onChange={(e) => upd((x) => { x.is_reorderable = e.target.checked; })} /></td>
                              <td className="px-1 text-center"><input aria-label="Active" type="checkbox" className="accent-[var(--brand)]" checked={o.is_active} onChange={(e) => upd((x) => { x.is_active = e.target.checked; })} /></td>
                              <td className="px-1"><IconButton icon="x" size={32} label="Remove option" onClick={() => editDef((d) => { d.groups[gi].options.splice(oi, 1); return d; })} /></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <Button size="sm" variant="ghost" icon="plus" className="mt-2" onClick={() => editDef((d) => {
                    const maxLayer = Math.max(0, ...d.groups.flatMap((x) => x.options.map((o) => o.layer_order)));
                    d.groups[gi].options.push({ key: tmpKey(), ingredient_id: null, name: null, price: null, calories: null, is_default: false, default_quantity: 0, min_quantity: 0, max_quantity: 1, is_removable: true, is_reorderable: true, layer_order: maxLayer + 5, portions_per_unit: 1, visual_override: null, is_active: true });
                    return d;
                  })}>Add option</Button>
                </Panel>
              ))}
              <Button variant="outline" icon="plus" onClick={() => editDef((d) => { d.groups.push({ name: { en: 'New step', ar: '' }, description: null, step: 'toppings', selection: 'multiple', min_select: 0, max_select: null, free_selections: 0, options: [] }); return d; })}>Add step</Button>
            </div>
          )}

          {tab === 'visual' && (
            <Panel title="Stack order (top of the list = top of the food)">
              <p className="mb-3 text-sm text-muted">Drag to change where each ingredient sits. Locked layers (bun, base) can't be moved by customers. The preview updates instantly.</p>
              <Reorder.Group axis="y" values={[...layered].reverse().map((o) => o.key)} className="space-y-1.5"
                onReorder={(topFirst: string[]) => editDef((d) => {
                  const bottomFirst = [...topFirst].reverse();
                  for (const g of d.groups) for (const o of g.options) { const i = bottomFirst.indexOf(o.key); if (i >= 0) o.layer_order = i * 10; }
                  return d;
                })}>
                {[...layered].reverse().map((o) => {
                  const ing = ingredients.find((i) => i.id === o.ingredient_id)!;
                  return (
                    <Reorder.Item key={o.key} value={o.key} className="flex cursor-grab items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2 text-sm active:cursor-grabbing">
                      <Icon name="grip" size={16} className="text-muted" />
                      <span className="size-4 rounded-full" style={{ background: ing.visual?.color }} />
                      <span className="flex-1 font-medium">{ing.name.en}</span>
                      {!o.is_reorderable && <Badge>Locked for customers</Badge>}
                      {o.is_default && <Badge tone="brand">Default</Badge>}
                    </Reorder.Item>
                  );
                })}
              </Reorder.Group>
              <p className="mt-4 text-xs text-muted">Shapes, colours, thickness and animations are edited per ingredient under Ingredients & stock.</p>
            </Panel>
          )}

          {tab === 'rules' && (
            <Panel title="Rules between options">
              {def.rules.map((r, ri) => (
                <div key={ri} className="mb-3 grid items-end gap-2 rounded-xl bg-surface-2 p-3 md:grid-cols-[1fr_140px_1fr_auto]">
                  <Select label="If customer picks" value={r.option_key} onChange={(e) => editDef((d) => { d.rules[ri].option_key = e.target.value; return d; })}>{allOptionKeys.map((k) => <option key={k} value={k}>{optionLabel(k)}</option>)}</Select>
                  <Select label="then" value={r.type} onChange={(e) => editDef((d) => { d.rules[ri].type = e.target.value as DefRule['type']; return d; })}><option value="excludes">can't add</option><option value="requires">must also have</option></Select>
                  <Select label="option" value={r.target_key} onChange={(e) => editDef((d) => { d.rules[ri].target_key = e.target.value; return d; })}>{allOptionKeys.map((k) => <option key={k} value={k}>{optionLabel(k)}</option>)}</Select>
                  <IconButton icon="trash" label="Remove rule" onClick={() => editDef((d) => { d.rules.splice(ri, 1); return d; })} />
                  <div className="md:col-span-4"><TrInput label="Message shown to customer (optional)" value={r.message} onChange={(v) => editDef((d) => { d.rules[ri].message = v; return d; })} /></div>
                </div>
              ))}
              <Button variant="outline" icon="plus" disabled={allOptionKeys.length < 2} onClick={() => editDef((d) => { d.rules.push({ type: 'excludes', option_key: allOptionKeys[0], target_key: allOptionKeys[1], message: null }); return d; })}>Add rule</Button>
            </Panel>
          )}

          {tab === 'presets' && (
            <Panel title="Chef's builds">
              <ul className="mb-4 space-y-2">
                {def.presets.map((p, pi) => (
                  <li key={pi} className="flex items-center gap-3 rounded-xl bg-surface-2 p-3 text-sm">
                    <div className="flex-1"><TrInput label="Name" value={p.name} onChange={(v) => editDef((d) => { d.presets[pi].name = v; return d; })} /><p className="mt-1 text-xs text-muted">{p.options.map((o) => `${optionLabel(o.key)}${o.qty > 1 ? ` ×${o.qty}` : ''}`).join(' · ')}</p></div>
                    <IconButton icon="trash" label="Remove" onClick={() => editDef((d) => { d.presets.splice(pi, 1); return d; })} />
                  </li>
                ))}
              </ul>
              {presetDraft ? (
                <div className="rounded-2xl border border-line p-3">
                  <FoodBuilder product={preview.product} configuration={presetDraft} onChange={setPresetDraft} currency={currency} allergenNames={{}} />
                  <div className="mt-3 flex justify-end gap-2">
                    <Button variant="ghost" onClick={() => setPresetDraft(null)}>Cancel</Button>
                    <Button onClick={() => {
                      const r = resolve(preview.product, presetDraft);
                      if (r.issues.length) return toast.error(r.issues[0].message);
                      editDef((d) => { d.presets.push({ name: { en: "Chef's build", ar: '' }, description: null, is_chef_pick: true, options: r.configuration.options.map((o) => ({ key: preview.idToKey.get(o.id)!, qty: o.qty })), layers: r.layerOrder.map((x) => preview.idToKey.get(x)!) }); return d; });
                      setPresetDraft(null);
                    }}>Add this build</Button>
                  </div>
                </div>
              ) : <Button variant="outline" icon="chef" onClick={() => setPresetDraft(preview.product.default_configuration)}>Compose a chef's build</Button>}
            </Panel>
          )}
        </div>

        <aside className="xl:sticky xl:top-20 xl:self-start">
          <Panel title="Live preview">
            <div className="rounded-2xl bg-surface-2 py-4">
              <FoodStack layers={toVisualLayers(resolved.layers)} layout={preview.product.layout} size="md" interactive />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-xl bg-surface-2 p-2"><dt className="text-xs text-muted">Default price</dt><dd className="font-bold">{(resolved.unitPrice / 100).toFixed(2)} {currency}</dd></div>
              <div className="rounded-xl bg-surface-2 p-2"><dt className="text-xs text-muted">Calories</dt><dd className="font-bold">{resolved.nutrition.calories} kcal</dd></div>
            </dl>
            {resolved.issues.length > 0 && <ul className="mt-3 list-inside list-disc text-xs text-danger">{resolved.issues.map((i, k) => <li key={k}>{i.message}</li>)}</ul>}
            {dirtyDef && <p className="mt-3 text-xs font-semibold text-warning">Unsaved builder changes</p>}
          </Panel>
        </aside>
      </div>
      <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete product?" message="It disappears from the menu. Past orders keep their records." confirmLabel="Delete" danger
        onConfirm={() => api.delete(`/admin/products/${id}`).then(() => navigate('/admin/products')).catch((e: ApiError) => toast.error(e.message))} />
    </div>
  );
}
