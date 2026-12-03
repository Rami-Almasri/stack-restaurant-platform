import { useState } from 'react';
import { Link } from 'react-router';
import { Badge, Input, Select, useDebounced } from '@/components/ui';
import { useApi } from '@/hooks/useApi';
import { api } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/money';
import { useRestaurant } from '@/store/restaurant';
import type { AdminOrder, OrderStatus } from '@/types/api';
import { PageHeader, Pagination, Table } from './ui';

export const STATUS_TONE: Record<OrderStatus, 'brand' | 'success' | 'danger' | 'warning' | 'neutral' | 'dark'> = {
  pending: 'brand', confirmed: 'warning', preparing: 'warning', ready: 'success', out_for_delivery: 'dark', delivered: 'success',
  cancelled: 'danger', rejected: 'danger', refunded: 'neutral',
};

export default function Orders() {
  const tz = useRestaurant((s) => s.restaurant?.timezone);
  const [f, setF] = useState({ q: '', status: '', type: '', payment_status: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const q = useDebounced(f.q, 300);
  const { data, loading } = useApi(() => api.page<AdminOrder[]>('/admin/orders', { ...f, q, page }), [q, f.status, f.type, f.payment_status, f.from, f.to, page]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setF({ ...f, [k]: e.target.value }); setPage(1); };

  return (
    <div>
      <PageHeader title="Orders" subtitle="Search by number, name, phone or email" />
      <div className="mb-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Input placeholder="Search…" value={f.q} onChange={set('q')} aria-label="Search orders" />
        <Select value={f.status} onChange={set('status')} aria-label="Status"><option value="">All statuses</option>{Object.keys(STATUS_TONE).map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}</Select>
        <Select value={f.type} onChange={set('type')} aria-label="Type"><option value="">All types</option><option value="delivery">Delivery</option><option value="pickup">Pickup</option><option value="dine_in">Dine-in</option></Select>
        <Select value={f.payment_status} onChange={set('payment_status')} aria-label="Payment"><option value="">All payments</option><option value="pending">Unpaid</option><option value="paid">Paid</option><option value="failed">Failed</option><option value="refunded">Refunded</option></Select>
        <Input type="date" value={f.from} onChange={set('from')} aria-label="From" />
        <Input type="date" value={f.to} onChange={set('to')} aria-label="To" />
      </div>
      <Table head={['#', 'Placed', 'Customer', 'Type', 'Items', 'Status', 'Payment', 'Total']} empty={!loading && !data?.data.length}>
        {data?.data.map((o) => (
          <tr key={o.id} className="hover:bg-surface-2/60">
            <td className="px-4 py-3 font-bold"><Link to={`/admin/orders/${o.id}`} className="hover:text-brand">#{o.number}</Link>{o.priority === 'high' && <Badge tone="brand" className="ms-1">!</Badge>}</td>
            <td className="px-4 py-3 text-muted">{formatDateTime(o.placed_at, undefined, tz)}</td>
            <td className="px-4 py-3">{o.customer_name}<span className="block text-xs text-muted" dir="ltr">{o.customer_phone}</span></td>
            <td className="px-4 py-3 capitalize">{o.type.replace('_', '-')}{o.table_number ? ` · T${o.table_number}` : ''}</td>
            <td className="px-4 py-3 text-muted">{o.items?.reduce((s, i) => s + i.quantity, 0)}</td>
            <td className="px-4 py-3"><Badge tone={STATUS_TONE[o.status]}>{o.status.replace(/_/g, ' ')}</Badge></td>
            <td className="px-4 py-3"><Badge tone={o.payment_status === 'paid' ? 'success' : o.payment_status === 'failed' ? 'danger' : 'neutral'}>{o.payment_method} · {o.payment_status}</Badge></td>
            <td className="px-4 py-3 font-semibold tabular">{formatMoney(o.total, o.currency)}</td>
          </tr>
        ))}
      </Table>
      <Pagination meta={data?.meta} onPage={setPage} />
    </div>
  );
}
