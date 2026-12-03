import { useState } from 'react';
import { useParams } from 'react-router';
import { Badge, Button, Input, Modal, Select, useDebounced } from '@/components/ui';
import { useApi } from '@/hooks/useApi';
import { api, ApiError } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/money';
import { useCurrency } from '@/store/restaurant';
import { toast } from '@/store/toast';
import { PageHeader, Pagination, Table } from './ui';

export default function People() {
  const { section = 'customers' } = useParams();
  if (section === 'staff') return <Staff />;
  if (section === 'audit') return <Audit />;
  if (section === 'messages') return <Messages />;
  return <Customers />;
}

function Customers() {
  const currency = useCurrency();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const query = useDebounced(q, 300);
  const { data } = useApi(() => api.page<{ id: number; name: string; email: string; phone: string | null; orders: number; lifetime_value: number; joined_at: string; marketing_opt_in: boolean }[]>('/admin/customers', { q: query, page }), [query, page]);
  return (
    <div>
      <PageHeader title="Customers" />
      <div className="mb-4 w-72"><Input placeholder="Search name, email, phone…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search" /></div>
      <Table head={['Customer', 'Phone', 'Orders', 'Lifetime value', 'Joined', 'Marketing']} empty={!data?.data.length}>
        {data?.data.map((c) => (
          <tr key={c.id}><td className="px-4 py-3"><b>{c.name}</b><span className="block text-xs text-muted">{c.email}</span></td><td className="px-4 py-3" dir="ltr">{c.phone}</td><td className="px-4 py-3 tabular">{c.orders}</td><td className="px-4 py-3 tabular">{formatMoney(c.lifetime_value, currency)}</td><td className="px-4 py-3 text-muted">{formatDateTime(c.joined_at, { dateStyle: 'medium' })}</td><td className="px-4 py-3">{c.marketing_opt_in ? <Badge tone="success">Opted in</Badge> : '—'}</td></tr>
        ))}
      </Table>
      <Pagination meta={data?.meta} onPage={setPage} />
    </div>
  );
}

function Staff() {
  const { data, reload } = useApi((s) => api.get<{ id: number; name: string; email: string; phone: string | null; role: string }[]>('/admin/staff', undefined, s), []);
  const [creating, setCreating] = useState<{ name: string; email: string; phone: string; role: string; password: string } | null>(null);
  const changeRole = async (id: number, role: string) => {
    try { await api.patch(`/admin/staff/${id}`, { role }); toast.success('Role updated — they will sign in again'); void reload(); } catch (e) { toast.error((e as ApiError).message); }
  };
  const create = async () => {
    try { await api.post('/admin/staff', creating); setCreating(null); void reload(); } catch (e) { toast.error(Object.values((e as ApiError).errors)[0]?.[0] ?? (e as ApiError).message); }
  };
  return (
    <div>
      <PageHeader title="Staff" subtitle="Admins manage everything · Managers run the menu and orders · Kitchen progresses orders and stock · Drivers see their deliveries" actions={<Button icon="plus" onClick={() => setCreating({ name: '', email: '', phone: '', role: 'kitchen', password: '' })}>Add staff</Button>} />
      <Table head={['Name', 'Email', 'Role', '']}>
        {data?.map((u) => (
          <tr key={u.id}><td className="px-4 py-3 font-semibold">{u.name}</td><td className="px-4 py-3 text-muted">{u.email}</td>
            <td className="px-4 py-3"><Select aria-label="Role" value={u.role} onChange={(e) => changeRole(u.id, e.target.value)} className="!h-9 !w-36">{['admin', 'manager', 'kitchen', 'driver'].map((r) => <option key={r}>{r}</option>)}</Select></td>
            <td className="px-4 py-3 text-end"><Button size="sm" variant="ghost" className="text-danger" onClick={() => api.delete(`/admin/staff/${u.id}`).then(reload).catch((e: ApiError) => toast.error(e.message))}>Remove</Button></td></tr>
        ))}
      </Table>
      <Modal open={!!creating} onClose={() => setCreating(null)} title="Add staff member" footer={<Button onClick={create}>Create</Button>}>
        {creating && <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Name" value={creating.name} onChange={(e) => setCreating({ ...creating, name: e.target.value })} />
          <Input label="Email" type="email" value={creating.email} onChange={(e) => setCreating({ ...creating, email: e.target.value })} />
          <Input label="Phone" value={creating.phone} onChange={(e) => setCreating({ ...creating, phone: e.target.value })} />
          <Select label="Role" value={creating.role} onChange={(e) => setCreating({ ...creating, role: e.target.value })}>{['admin', 'manager', 'kitchen', 'driver'].map((r) => <option key={r}>{r}</option>)}</Select>
          <div className="sm:col-span-2"><Input label="Temporary password (min 10, letters + numbers)" type="password" value={creating.password} onChange={(e) => setCreating({ ...creating, password: e.target.value })} /></div>
        </div>}
      </Modal>
    </div>
  );
}

function Audit() {
  const [page, setPage] = useState(1);
  const { data } = useApi(() => api.page<{ id: number; action: string; type: string | null; label: string | null; changes: Record<string, [unknown, unknown]> | null; user: string | null; ip: string | null; at: string }[]>('/admin/audit', { page }), [page]);
  const show = (v: unknown) => (v === null || v === undefined ? '∅' : typeof v === 'object' ? JSON.stringify(v).slice(0, 60) : String(v));
  return (
    <div>
      <PageHeader title="Audit log" subtitle="Who changed what, and when" />
      <Table head={['When', 'Who', 'Action', 'Item', 'Changes']} empty={!data?.data.length}>
        {data?.data.map((l) => (
          <tr key={l.id} className="align-top"><td className="whitespace-nowrap px-4 py-3 text-muted">{formatDateTime(l.at)}</td><td className="px-4 py-3">{l.user ?? 'System'}</td><td className="px-4 py-3 font-mono text-xs">{l.action}</td><td className="px-4 py-3">{l.label}</td>
            <td className="px-4 py-3 text-xs">{l.changes ? Object.entries(l.changes).map(([k, [a, b]]) => <div key={k}><b>{k}</b>: {show(a)} → {show(b)}</div>) : '—'}</td></tr>
        ))}
      </Table>
      <Pagination meta={data?.meta} onPage={setPage} />
    </div>
  );
}

function Messages() {
  const { data, reload } = useApi(() => api.page<{ id: number; topic: string; name: string; email: string; order_number: string | null; message: string; resolved_at: string | null; created_at: string }[]>('/admin/messages'), []);
  return (
    <div>
      <PageHeader title="Support inbox" />
      <ul className="space-y-3">
        {data?.data.map((m) => (
          <li key={m.id} className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex flex-wrap items-center gap-2"><Badge tone="brand">{m.topic}</Badge><b>{m.name}</b><a href={`mailto:${m.email}`} className="text-sm text-brand">{m.email}</a>{m.order_number && <span className="text-sm text-muted">Order #{m.order_number}</span>}<span className="ms-auto text-xs text-muted">{formatDateTime(m.created_at)}</span></div>
            <p className="mt-2 whitespace-pre-line text-sm">{m.message}</p>
            {m.resolved_at ? <Badge tone="success" className="mt-2">Resolved</Badge> : <Button size="sm" variant="outline" className="mt-2" onClick={() => api.post(`/admin/messages/${m.id}/resolve`).then(reload)}>Mark resolved</Button>}
          </li>
        ))}
        {!data?.data.length && <p className="text-muted">No messages.</p>}
      </ul>
    </div>
  );
}
