import type { ReactNode } from 'react';
import { Button, cn, Input } from '@/components/ui';
import type { PageMeta } from '@/types/api';

/** Shared admin building blocks (kept small and plain: staff need clarity, not decoration). */

export type Tr = { en?: string | null; ar?: string | null } | null | undefined;

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-3xl font-black">{title}</h1>{subtitle && <p className="text-muted">{subtitle}</p>}</div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function StatCard({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'danger' | 'success' }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted">{label}</p>
      <p className={cn('mt-1 text-2xl font-black tabular', tone === 'danger' && 'text-danger', tone === 'success' && 'text-success')}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-surface-2 text-start text-xs uppercase tracking-wider text-muted">
          <tr>{head.map((h, i) => <th key={i} className="px-4 py-3 text-start font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
      {empty && <p className="p-8 text-center text-muted">Nothing here yet.</p>}
    </div>
  );
}

export function Pagination({ meta, onPage }: { meta?: PageMeta; onPage: (p: number) => void }) {
  if (!meta || meta.last_page <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-between text-sm">
      <span className="text-muted">Page {meta.current_page} of {meta.last_page} · {meta.total} total</span>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={meta.current_page <= 1} onClick={() => onPage(meta.current_page - 1)}>Previous</Button>
        <Button size="sm" variant="outline" disabled={meta.current_page >= meta.last_page} onClick={() => onPage(meta.current_page + 1)}>Next</Button>
      </div>
    </div>
  );
}

/** English + Arabic side by side; Arabic input is RTL. */
export function TrInput({ label, value, onChange, textarea, error }: { label: string; value: Tr; onChange: (v: { en: string; ar: string }) => void; textarea?: boolean; error?: string }) {
  const v = { en: value?.en ?? '', ar: value?.ar ?? '' };
  const cls = 'w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none';
  return (
    <div className="space-y-1">
      <span className="text-sm font-medium">{label}</span>
      <div className="grid gap-2 sm:grid-cols-2">
        {textarea ? <textarea aria-label={`${label} (English)`} className={cls} rows={3} value={v.en} onChange={(e) => onChange({ ...v, en: e.target.value })} placeholder="English" />
          : <input aria-label={`${label} (English)`} className={cls} value={v.en} onChange={(e) => onChange({ ...v, en: e.target.value })} placeholder="English" />}
        {textarea ? <textarea aria-label={`${label} (Arabic)`} dir="rtl" className={cls} rows={3} value={v.ar} onChange={(e) => onChange({ ...v, ar: e.target.value })} placeholder="العربية" />
          : <input aria-label={`${label} (Arabic)`} dir="rtl" className={cls} value={v.ar} onChange={(e) => onChange({ ...v, ar: e.target.value })} placeholder="العربية" />}
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

/** Money input in major units, stored as integer cents. */
export function MoneyInput({ label, value, onChange, allowEmpty, hint }: { label: string; value: number | null | undefined; onChange: (cents: number | null) => void; allowEmpty?: boolean; hint?: string }) {
  return (
    <Input label={label} type="number" inputMode="decimal" step="0.01" min="0" hint={hint}
      value={value === null || value === undefined ? '' : (value / 100).toFixed(2)}
      onChange={(e) => onChange(e.target.value === '' ? (allowEmpty ? null : 0) : Math.round(parseFloat(e.target.value) * 100))} />
  );
}

/** Lightweight SVG bar chart (no chart library in the bundle). */
export function BarChart({ data, format, height = 180 }: { data: { label: string; value: number }[]; format: (v: number) => string; height?: number }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const w = 100 / Math.max(1, data.length);
  return (
    <div>
      <svg viewBox={`0 0 100 ${height / 3}`} preserveAspectRatio="none" className="h-44 w-full" role="img" aria-label="Sales chart">
        {data.map((d, i) => {
          const h = (d.value / max) * (height / 3 - 2);
          return (
            <rect key={d.label} x={i * w + w * 0.15} width={w * 0.7} y={height / 3 - h} height={Math.max(0.4, h)} rx={0.6} fill="var(--brand)" opacity={d.value ? 0.9 : 0.15}>
              <title>{`${d.label}: ${format(d.value)}`}</title>
            </rect>
          );
        })}
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-muted"><span>{data[0]?.label}</span><span>{data[data.length - 1]?.label}</span></div>
    </div>
  );
}

export function HBarList({ rows, format }: { rows: { label: string; value: number }[]; format?: (v: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="text-sm text-muted">No data yet.</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} className="text-sm">
          <div className="flex justify-between"><span className="truncate">{r.label}</span><span className="tabular font-semibold">{format ? format(r.value) : r.value}</span></div>
          <div className="mt-1 h-1.5 rounded-full bg-surface-2"><div className="h-full rounded-full bg-brand" style={{ width: `${(r.value / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

export function Panel({ title, children, actions, className }: { title?: string; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-2xl border border-line bg-surface p-5', className)}>
      {(title || actions) && <div className="mb-4 flex items-center justify-between gap-2">{title && <h2 className="font-bold">{title}</h2>}{actions}</div>}
      {children}
    </section>
  );
}
