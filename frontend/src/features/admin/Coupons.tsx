import { useState } from 'react';
import { Badge, Button, Input, Modal, Select, Switch } from '@/components/ui';
import { useApi } from '@/hooks/useApi';
import { api, ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { useCurrency } from '@/store/restaurant';
import { toast } from '@/store/toast';
import type { AdminIngredient } from './Ingredients';
import { MoneyInput, PageHeader, Table, TrInput, type Tr } from './ui';

interface Coupon {
  id?: number; code: string; description: Tr; type: string; value: number; max_discount: number | null; min_order_amount: number;
  free_ingredient_id: number | null; buy_quantity: number | null; get_quantity: number | null; first_order_only: boolean; usage_limit: number | null;
  per_customer_limit: number | null; used_count?: number; starts_at: string | null; ends_at: string | null; is_active: boolean; is_public: boolean;
  total_discount?: number; state?: string;
}
const EMPTY: Coupon = { code: '', description: { en: '', ar: '' }, type: 'percent', value: 1000, max_discount: null, min_order_amount: 0, free_ingredient_id: null, buy_quantity: 1, get_quantity: 1, first_order_only: false, usage_limit: null, per_customer_limit: null, starts_at: null, ends_at: null, is_active: true, is_public: false };

export default function Coupons() {
  const currency = useCurrency();
  const { data, reload } = useApi(() => api.page<Coupon[]>('/admin/coupons'), []);
  const ingredients = useApi((s) => api.get<{ items: AdminIngredient[] }>('/admin/ingredients', undefined, s), []);
  const [editing, setEditing] = useState<Coupon | null>(null);
  const describe = (c: Coupon) => ({
    percent: `${c.value / 100}% off${c.max_discount ? ` (max ${formatMoney(c.max_discount, currency)})` : ''}`,
    fixed: `${formatMoney(c.value, currency)} off`, free_delivery: 'Free delivery', free_ingredient: 'Free ingredient', bxgy: `Buy ${c.buy_quantity} get ${c.get_quantity}`,
  } as Record<string, string>)[c.type];

  const save = async () => {
    if (!editing) return;
    try {
      const body = { ...editing, starts_at: editing.starts_at || null, ends_at: editing.ends_at || null };
      if (editing.id) await api.patch(`/admin/coupons/${editing.id}`, body); else await api.post('/admin/coupons', body);
      setEditing(null);
      void reload();
    } catch (e) { toast.error(Object.values((e as ApiError).errors)[0]?.[0] ?? (e as ApiError).message); }
  };
  const e = editing;

  return (
    <div>
      <PageHeader title="Coupons & promotions" actions={<Button icon="plus" onClick={() => setEditing({ ...EMPTY })}>New coupon</Button>} />
      <Table head={['Code', 'Offer', 'Conditions', 'Used', 'Discount given', 'Status']} empty={!data?.data.length}>
        {data?.data.map((c) => (
          <tr key={c.id} className="cursor-pointer hover:bg-surface-2/60" onClick={() => setEditing(c)}>
            <td className="px-4 py-3 font-mono font-bold">{c.code}{c.is_public && <Badge className="ms-2">Public</Badge>}</td>
            <td className="px-4 py-3">{describe(c)}</td>
            <td className="px-4 py-3 text-xs text-muted">{[c.min_order_amount ? `min ${formatMoney(c.min_order_amount, currency)}` : '', c.first_order_only ? 'first order' : '', c.per_customer_limit ? `${c.per_customer_limit}/customer` : ''].filter(Boolean).join(' · ') || '—'}</td>
            <td className="px-4 py-3 tabular">{c.used_count}{c.usage_limit ? ` / ${c.usage_limit}` : ''}</td>
            <td className="px-4 py-3 tabular">{formatMoney(c.total_discount ?? 0, currency)}</td>
            <td className="px-4 py-3"><Badge tone={c.state === 'active' ? 'success' : c.state === 'scheduled' ? 'brand' : 'neutral'}>{c.state}</Badge></td>
          </tr>
        ))}
      </Table>
      <Modal open={!!e} onClose={() => setEditing(null)} title={e?.id ? `Coupon ${e.code}` : 'New coupon'} size="lg" footer={<>
        {e?.id && <Button variant="ghost" className="me-auto text-danger" onClick={() => api.delete(`/admin/coupons/${e.id}`).then(() => { setEditing(null); void reload(); })}>Delete</Button>}
        <Button onClick={save}>Save</Button></>}>
        {e && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Code" value={e.code} onChange={(x) => setEditing({ ...e, code: x.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })} />
            <Select label="Type" value={e.type} onChange={(x) => setEditing({ ...e, type: x.target.value })}>
              <option value="percent">Percentage off</option><option value="fixed">Fixed amount off</option><option value="free_delivery">Free delivery</option><option value="free_ingredient">Free ingredient</option><option value="bxgy">Buy X get Y</option>
            </Select>
            <div className="sm:col-span-2"><TrInput label="Description (shown to customers)" value={e.description} onChange={(v) => setEditing({ ...e, description: v })} /></div>
            {e.type === 'percent' && <><Input label="Percent off" type="number" min={1} max={100} value={e.value / 100} onChange={(x) => setEditing({ ...e, value: Math.round(Number(x.target.value) * 100) })} /><MoneyInput label="Max discount" value={e.max_discount} allowEmpty onChange={(v) => setEditing({ ...e, max_discount: v })} /></>}
            {e.type === 'fixed' && <MoneyInput label="Amount off" value={e.value} onChange={(v) => setEditing({ ...e, value: v ?? 0 })} />}
            {e.type === 'free_ingredient' && <Select label="Free ingredient" value={e.free_ingredient_id ?? ''} onChange={(x) => setEditing({ ...e, free_ingredient_id: Number(x.target.value) || null })}><option value="">Choose…</option>{ingredients.data?.items.map((i) => <option key={i.id} value={i.id}>{i.name.en}</option>)}</Select>}
            {e.type === 'bxgy' && <><Input label="Buy" type="number" min={1} value={e.buy_quantity ?? 1} onChange={(x) => setEditing({ ...e, buy_quantity: Number(x.target.value) })} /><Input label="Get free" type="number" min={1} value={e.get_quantity ?? 1} onChange={(x) => setEditing({ ...e, get_quantity: Number(x.target.value) })} /></>}
            <MoneyInput label="Minimum order" value={e.min_order_amount} onChange={(v) => setEditing({ ...e, min_order_amount: v ?? 0 })} />
            <Input label="Total usage limit" type="number" min={1} value={e.usage_limit ?? ''} onChange={(x) => setEditing({ ...e, usage_limit: x.target.value ? Number(x.target.value) : null })} />
            <Input label="Per customer limit" type="number" min={1} value={e.per_customer_limit ?? ''} onChange={(x) => setEditing({ ...e, per_customer_limit: x.target.value ? Number(x.target.value) : null })} />
            <Input label="Starts" type="datetime-local" value={e.starts_at?.slice(0, 16) ?? ''} onChange={(x) => setEditing({ ...e, starts_at: x.target.value })} />
            <Input label="Ends" type="datetime-local" value={e.ends_at?.slice(0, 16) ?? ''} onChange={(x) => setEditing({ ...e, ends_at: x.target.value })} />
            <div className="flex flex-wrap gap-6 sm:col-span-2">
              <Switch checked={e.is_active} onChange={(v) => setEditing({ ...e, is_active: v })} label="Active" />
              <Switch checked={e.is_public} onChange={(v) => setEditing({ ...e, is_public: v })} label="Show on Offers page" />
              <Switch checked={e.first_order_only} onChange={(v) => setEditing({ ...e, first_order_only: v })} label="First order only" />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
