import { Reorder } from 'motion/react';
import { useEffect, useState } from 'react';
import { Badge, Button, Icon, Input, Modal, Switch } from '@/components/ui';
import { useApi } from '@/hooks/useApi';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/store/toast';
import { PageHeader, TrInput, type Tr } from './ui';

interface Cat { id: number; slug: string; name: Tr; description: Tr; icon: string | null; sort: number; is_active: boolean; products_count: number | null; seo: { title?: string; description?: string } | null }

export default function Categories() {
  const { data, reload } = useApi((s) => api.get<Cat[]>('/admin/categories', undefined, s), []);
  const [items, setItems] = useState<Cat[]>([]);
  const [editing, setEditing] = useState<Partial<Cat> | null>(null);
  useEffect(() => { if (data) setItems(data); }, [data]);

  const persistOrder = async (list: Cat[]) => {
    try { await api.post('/admin/categories/reorder', { ids: list.map((c) => c.id) }); } catch (e) { toast.error((e as ApiError).message); }
  };
  const save = async () => {
    if (!editing) return;
    try {
      if (editing.id) await api.patch(`/admin/categories/${editing.id}`, editing);
      else await api.post('/admin/categories', editing);
      setEditing(null);
      void reload();
    } catch (e) { toast.error(Object.values((e as ApiError).errors)[0]?.[0] ?? (e as ApiError).message); }
  };

  return (
    <div>
      <PageHeader title="Categories" subtitle="Drag to set menu order" actions={<Button icon="plus" onClick={() => setEditing({ name: { en: '', ar: '' }, is_active: true })}>New category</Button>} />
      <Reorder.Group axis="y" values={items} onReorder={setItems} className="space-y-2">
        {items.map((c) => (
          <Reorder.Item key={c.id} value={c} onDragEnd={() => persistOrder(items)} className="flex cursor-grab items-center gap-3 rounded-2xl border border-line bg-surface p-4 active:cursor-grabbing">
            <Icon name="grip" className="text-muted" />
            <div className="flex-1"><p className="font-bold">{c.name?.en} <span className="font-normal text-muted" dir="rtl">{c.name?.ar}</span></p><p className="text-xs text-muted">/{c.slug} · {c.products_count} products</p></div>
            {!c.is_active && <Badge>Hidden</Badge>}
            <Button size="sm" variant="ghost" icon="edit" onClick={() => setEditing(c)}>Edit</Button>
          </Reorder.Item>
        ))}
      </Reorder.Group>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit category' : 'New category'} footer={<>
        {editing?.id && <Button variant="ghost" className="me-auto text-danger" onClick={() => api.delete(`/admin/categories/${editing.id}`).then(() => { setEditing(null); void reload(); }).catch((e: ApiError) => toast.error(e.message))}>Delete</Button>}
        <Button onClick={save}>Save</Button></>}>
        {editing && (
          <div className="space-y-4">
            <TrInput label="Name" value={editing.name} onChange={(v) => setEditing({ ...editing, name: v })} />
            <TrInput label="Description" value={editing.description} onChange={(v) => setEditing({ ...editing, description: v })} textarea />
            <Input label="URL slug" value={editing.slug ?? ''} onChange={(e) => setEditing({ ...editing, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} />
            <Input label="SEO title" value={editing.seo?.title ?? ''} onChange={(e) => setEditing({ ...editing, seo: { ...editing.seo, title: e.target.value } })} />
            <Switch checked={!!editing.is_active} onChange={(v) => setEditing({ ...editing, is_active: v })} label="Visible on menu" />
          </div>
        )}
      </Modal>
    </div>
  );
}
