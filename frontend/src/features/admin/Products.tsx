import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Badge, Button, Checkbox, ConfirmDialog, Input, Select, useDebounced } from '@/components/ui';
import { useApi } from '@/hooks/useApi';
import { api, ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { useCurrency } from '@/store/restaurant';
import { toast } from '@/store/toast';
import { PageHeader, Pagination, Table, type Tr } from './ui';

export interface AdminProductRow {
  id: number; slug: string; name: Tr; base_price: number; is_active: boolean; is_featured: boolean; is_popular: boolean; is_customizable: boolean;
  builder_template: string; category: string | null; category_id: number; options_count: number | null; published_at: string | null; rating_avg: number; rating_count: number;
}

export default function Products() {
  const currency = useCurrency();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number[]>([]);
  const [bulk, setBulk] = useState<{ action: string; category_id?: number } | null>(null);
  const query = useDebounced(q, 300);
  const cats = useApi((s) => api.get<{ id: number; name: Tr }[]>('/admin/categories', undefined, s), []);
  const list = useApi(() => api.page<AdminProductRow[]>('/admin/products', { q: query, category_id: categoryId, status, page }), [query, categoryId, status, page]);
  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const runBulk = async () => {
    if (!bulk) return;
    try {
      await api.post('/admin/products/bulk', { ids: selected, ...bulk });
      toast.success('Products updated');
      setSelected([]);
      void list.reload();
    } catch (e) { toast.error((e as ApiError).message); }
  };

  return (
    <div>
      <PageHeader title="Products" subtitle="Menu items, prices, builder configuration and visuals" actions={<Button icon="plus" onClick={() => navigate('/admin/products/new')}>New product</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="w-64"><Input placeholder="Search products…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search" /></div>
        <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Category" className="!w-48"><option value="">All categories</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name?.en}</option>)}</Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className="!w-40"><option value="">Any status</option><option value="active">Published</option><option value="inactive">Hidden</option><option value="scheduled">Scheduled</option></Select>
        {selected.length > 0 && (
          <div className="ms-auto flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 px-3 py-1.5 text-sm">
            <b>{selected.length} selected</b>
            <Button size="sm" variant="outline" onClick={() => setBulk({ action: 'activate' })}>Publish</Button>
            <Button size="sm" variant="outline" onClick={() => setBulk({ action: 'deactivate' })}>Hide</Button>
            <Button size="sm" variant="outline" onClick={() => setBulk({ action: 'feature' })}>Feature</Button>
            <Select aria-label="Move to category" className="!h-9 !w-40" value="" onChange={(e) => e.target.value && setBulk({ action: 'move', category_id: Number(e.target.value) })}>
              <option value="">Move to…</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name?.en}</option>)}
            </Select>
          </div>
        )}
      </div>
      <Table head={['', 'Product', 'Category', 'Builder', 'Price', 'Rating', 'Status']} empty={!list.loading && !list.data?.data.length}>
        {list.data?.data.map((p) => (
          <tr key={p.id} className="hover:bg-surface-2/60">
            <td className="px-4 py-3"><Checkbox checked={selected.includes(p.id)} onChange={() => toggle(p.id)} label={<span className="sr-only">Select {p.name?.en}</span>} /></td>
            <td className="px-4 py-3"><Link to={`/admin/products/${p.id}`} className="font-semibold hover:text-brand">{p.name?.en}</Link><span className="block text-xs text-muted" dir="rtl">{p.name?.ar}</span></td>
            <td className="px-4 py-3 text-muted">{p.category}</td>
            <td className="px-4 py-3 text-muted">{p.is_customizable ? `${p.builder_template} · ${p.options_count} options` : '—'}</td>
            <td className="px-4 py-3 tabular font-semibold">{formatMoney(p.base_price, currency)}</td>
            <td className="px-4 py-3 text-muted">{p.rating_count ? `★ ${p.rating_avg} (${p.rating_count})` : '—'}</td>
            <td className="px-4 py-3"><div className="flex gap-1">{p.is_active ? <Badge tone="success">Published</Badge> : <Badge>Hidden</Badge>}{p.is_featured && <Badge tone="brand">Featured</Badge>}</div></td>
          </tr>
        ))}
      </Table>
      <Pagination meta={list.data?.meta} onPage={setPage} />
      <ConfirmDialog open={!!bulk} onClose={() => setBulk(null)} title="Apply to selected products?" message={`${bulk?.action} → ${selected.length} products`} confirmLabel="Apply" onConfirm={runBulk} />
    </div>
  );
}
