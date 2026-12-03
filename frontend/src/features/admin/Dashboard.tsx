import { useState } from 'react';
import { Link } from 'react-router';
import { Badge, Button, ErrorState, Skeleton } from '@/components/ui';
import { useApi } from '@/hooks/useApi';
import { api } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { useCurrency } from '@/store/restaurant';
import { toast } from '@/store/toast';
import { BarChart, HBarList, PageHeader, Panel, StatCard } from './ui';

interface DashboardData {
  kpis: { revenue: number; orders: number; average_order_value: number; cancellation_rate: number; new_customers: number; avg_prep_minutes: number | null; customization_revenue: number };
  funnel: { step: string; sessions: number; rate: number }[];
  cart_abandonment: { carts: number; abandoned: number; rate: number };
  sales_by_day: { period: string; orders: number; revenue: number }[];
  by_type: { type: string; orders: number; revenue: number }[];
  top_products: { product_id: number; product_name: string; units: number; revenue: number; customized_units: number }[];
  ingredients: { most_added: { name: string; times: number }[]; most_removed: { name: string; times: number }[]; most_chosen: { name: string; times: number }[]; most_profitable_extras: { name: string; revenue: number }[]; avg_customizations_per_item: number };
  popular_builds: { product: string; times: number; changes: string[] }[];
  alerts: { low_stock: { id: number; name: string; stock: number; available: boolean }[]; pending_orders: number; long_preparation: number; failed_payments: number };
}

const RANGES = [{ days: 7, label: '7 days' }, { days: 30, label: '30 days' }, { days: 90, label: '90 days' }];
const iso = (d: Date) => d.toISOString().slice(0, 10);

export default function Dashboard() {
  const currency = useCurrency();
  const [days, setDays] = useState(30);
  const from = iso(new Date(Date.now() - (days - 1) * 86400000));
  const to = iso(new Date());
  const { data, error, reload } = useApi((s) => api.get<DashboardData>('/admin/dashboard', { from, to }, s), [days]);
  const money = (v: number) => formatMoney(v, currency);
  const exportCsv = (report: string) => api.download(`/admin/reports/export/${report}`, { from, to }, `stack-${report}-${from}-${to}.csv`).catch((e: Error) => toast.error(e.message));

  if (error) return <ErrorState message={error.message} onRetry={reload} />;

  return (
    <div>
      <PageHeader title="Dashboard" subtitle={`${from} → ${to}`} actions={<>
        {RANGES.map((r) => <Button key={r.days} size="sm" variant={days === r.days ? 'secondary' : 'outline'} onClick={() => setDays(r.days)}>{r.label}</Button>)}
      </>} />
      {!data ? <div className="grid gap-4 md:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div> : (
        <div className="space-y-6">
          {(data.alerts.pending_orders > 0 || data.alerts.low_stock.length > 0 || data.alerts.long_preparation > 0 || data.alerts.failed_payments > 0) && (
            <div className="flex flex-wrap gap-2">
              {data.alerts.pending_orders > 0 && <Link to="/kitchen"><Badge tone="brand" className="py-1.5 text-sm">{data.alerts.pending_orders} pending orders →</Badge></Link>}
              {data.alerts.long_preparation > 0 && <Badge tone="danger" className="py-1.5 text-sm">{data.alerts.long_preparation} orders taking too long</Badge>}
              {data.alerts.failed_payments > 0 && <Badge tone="danger" className="py-1.5 text-sm">{data.alerts.failed_payments} failed payments (24h)</Badge>}
              {data.alerts.low_stock.map((i) => <Link key={i.id} to="/admin/ingredients?stock=low"><Badge tone="warning" className="py-1.5 text-sm">Low stock: {i.name} ({i.stock})</Badge></Link>)}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Revenue" value={money(data.kpis.revenue)} hint={`${money(data.kpis.customization_revenue)} from customisation`} />
            <StatCard label="Orders" value={data.kpis.orders} hint={`${data.kpis.cancellation_rate}% cancelled`} />
            <StatCard label="Average order" value={money(data.kpis.average_order_value)} hint={`${data.ingredients.avg_customizations_per_item} changes per item`} />
            <StatCard label="Avg. prep time" value={data.kpis.avg_prep_minutes !== null ? `${data.kpis.avg_prep_minutes} min` : '—'} hint={`${data.kpis.new_customers} new customers`} />
          </div>
          <div className="grid gap-6 xl:grid-cols-3">
            <Panel title="Sales by day" className="xl:col-span-2" actions={<Button size="sm" variant="ghost" icon="download" onClick={() => exportCsv('orders')}>CSV</Button>}>
              <BarChart data={data.sales_by_day.map((d) => ({ label: d.period, value: d.revenue }))} format={money} />
              <div className="mt-4 flex flex-wrap gap-4 text-sm">
                {data.by_type.map((t) => <span key={t.type} className="text-muted"><b className="capitalize text-ink">{t.type.replace('_', '-')}</b> {t.orders} orders · {money(Number(t.revenue))}</span>)}
              </div>
            </Panel>
            <Panel title="Builder funnel">
              <ol className="space-y-2">
                {data.funnel.map((f) => (
                  <li key={f.step} className="text-sm">
                    <div className="flex justify-between"><span className="capitalize">{f.step.replace(/_/g, ' ')}</span><span className="tabular">{f.sessions} · {f.rate}%</span></div>
                    <div className="mt-1 h-2 rounded-full bg-surface-2"><div className="h-full rounded-full bg-brand" style={{ width: `${f.rate}%` }} /></div>
                  </li>
                ))}
              </ol>
              <p className="mt-4 text-sm text-muted">Cart abandonment: <b className="text-ink">{data.cart_abandonment.rate}%</b> ({data.cart_abandonment.abandoned}/{data.cart_abandonment.carts})</p>
            </Panel>
          </div>
          <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-4">
            <Panel title="Top products" actions={<Button size="sm" variant="ghost" icon="download" onClick={() => exportCsv('products')}>CSV</Button>}>
              <HBarList rows={data.top_products.map((p) => ({ label: `${p.product_name} (${Math.round((p.customized_units / Math.max(1, p.units)) * 100)}% custom)`, value: Number(p.units) }))} />
            </Panel>
            <Panel title="Most added ingredients" actions={<Button size="sm" variant="ghost" icon="download" onClick={() => exportCsv('ingredients')}>CSV</Button>}>
              <HBarList rows={data.ingredients.most_added.map((r) => ({ label: r.name, value: Number(r.times) }))} />
            </Panel>
            <Panel title="Most removed ingredients"><HBarList rows={data.ingredients.most_removed.map((r) => ({ label: r.name, value: Number(r.times) }))} /></Panel>
            <Panel title="Most profitable extras"><HBarList rows={data.ingredients.most_profitable_extras.map((r) => ({ label: r.name, value: Number(r.revenue) }))} format={money} /></Panel>
          </div>
          <Panel title="Popular custom builds" actions={<Button size="sm" variant="ghost" icon="download" onClick={() => exportCsv('coupons')}>Coupon CSV</Button>}>
            {data.popular_builds.length === 0 ? <p className="text-sm text-muted">No customised orders yet.</p> : (
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {data.popular_builds.map((b, i) => (
                  <li key={i} className="rounded-xl bg-surface-2 p-3 text-sm"><p className="font-bold">{b.product} <span className="font-normal text-muted">× {b.times}</span></p><p className="mt-1 text-muted">{b.changes.join(' · ') || 'Default'}</p></li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
