import { Link } from 'react-router';
import { ProductCard } from '@/components/food/ProductCard';
import { Badge, Card, Icon } from '@/components/ui';
import { useApi } from '@/hooks/useApi';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/money';
import { useSeo } from '@/lib/seo';
import { useCurrency } from '@/store/restaurant';
import { toast } from '@/store/toast';
import type { ProductCard as CardT } from '@/types/api';

interface Offer { code: string; type: string; description: string | null; min_order_amount: number; first_order_only: boolean; ends_at: string | null }

export default function Offers() {
  const t = useT();
  useSeo();
  const currency = useCurrency();
  const offers = useApi((s) => api.get<Offer[]>('/offers', undefined, s), []);
  const combos = useApi((s) => api.get<CardT[]>('/products', { category: 'meals' }, s), []);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 md:px-6">
      <h1 className="mb-6 text-4xl font-black">{t('home.offersTitle')}</h1>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {(offers.data ?? []).map((o) => (
          <Card key={o.code} className="flex flex-col gap-3 p-5">
            <div className="flex items-center justify-between"><Badge tone="brand"><Icon name="tag" size={12} />{o.type.replace('_', ' ')}</Badge>{o.first_order_only && <Badge>1st</Badge>}</div>
            <p className="text-lg font-bold">{o.description}</p>
            <div className="mt-auto flex items-center justify-between">
              <button onClick={() => navigator.clipboard.writeText(o.code).then(() => toast.success(t('common.copied')))} className="rounded-xl border border-dashed border-brand px-3 py-1.5 font-mono font-bold tracking-wider text-brand">{o.code}</button>
              <span className="text-xs text-muted">{o.min_order_amount ? `≥ ${formatMoney(o.min_order_amount, currency)}` : ''}{o.ends_at ? ` · ${formatDateTime(o.ends_at, { dateStyle: 'medium' })}` : ''}</span>
            </div>
          </Card>
        ))}
      </div>
      {(combos.data?.length ?? 0) > 0 && (
        <section className="mt-12">
          <h2 className="mb-4 text-2xl font-black"><Link to="/menu/meals">{t('home.featured')}</Link></h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{combos.data!.map((p) => <ProductCard key={p.id} product={p} />)}</div>
        </section>
      )}
    </div>
  );
}
