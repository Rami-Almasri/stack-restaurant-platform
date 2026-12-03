import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ProductCard, ProductCardSkeleton } from '@/components/food/ProductCard';
import { Button, Checkbox, cn, Drawer, EmptyState, ErrorState, Icon, Select, useDebounced } from '@/components/ui';
import { useApi } from '@/hooks/useApi';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useSeo } from '@/lib/seo';
import type { Allergen, Category, ProductCard as Card } from '@/types/api';

const DIETS = ['vegetarian', 'vegan', 'halal', 'spicy', 'low_calorie', 'high_protein'] as const;

export default function Menu() {
  const t = useT();
  const { category } = useParams();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const query = useDebounced(q.trim(), 250);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const dietary = params.getAll('dietary');
  const exclude = params.getAll('exclude');
  const sort = params.get('sort') ?? '';
  const maxCalories = params.get('kcal') ?? '';
  useSeo();

  const categories = useApi((s) => api.get<Category[]>('/categories', undefined, s), []);
  const allergens = useApi((s) => api.get<Allergen[]>('/allergens', undefined, s), []);
  const products = useApi((s) => api.get<Card[]>('/products', {
    category, q: query || undefined, dietary, exclude_allergens: exclude, sort: sort || undefined, max_calories: maxCalories || undefined,
  }, s), [category, query, dietary.join(), exclude.join(), sort, maxCalories]);

  const toggle = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    const all = next.getAll(key);
    next.delete(key);
    (all.includes(value) ? all.filter((v) => v !== value) : [...all, value]).forEach((v) => next.append(key, v));
    setParams(next, { replace: true });
  };
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };
  const activeCount = dietary.length + exclude.length + (maxCalories ? 1 : 0);
  const current = categories.data?.find((c) => c.slug === category);

  const grouped = useMemo(() => {
    if (category || query || activeCount || sort) return null;
    const map = new Map<string, Card[]>();
    for (const p of products.data ?? []) {
      const k = p.category?.name ?? '';
      map.set(k, [...(map.get(k) ?? []), p]);
    }
    return [...map.entries()];
  }, [products.data, category, query, activeCount, sort]);

  const filters = (
    <div className="space-y-6">
      <fieldset>
        <legend className="mb-2 text-sm font-bold">{t('menu.dietary')}</legend>
        <div className="flex flex-wrap gap-2">
          {DIETS.map((d) => (
            <button key={d} onClick={() => toggle('dietary', d)} aria-pressed={dietary.includes(d)}
              className={cn('rounded-full border px-3 py-1.5 text-sm font-semibold transition', dietary.includes(d) ? 'border-ink bg-ink text-bg' : 'border-line bg-surface')}>{t(`diet.${d}`)}</button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-bold">{t('menu.allergens')}</legend>
        <div className="grid grid-cols-2 gap-2">{(allergens.data ?? []).map((a) => <Checkbox key={a.code} checked={exclude.includes(a.code)} onChange={() => toggle('exclude', a.code)} label={a.name} />)}</div>
      </fieldset>
      <Select label={t('menu.maxCalories')} value={maxCalories} onChange={(e) => set('kcal', e.target.value)}>
        <option value="">{t('common.all')}</option>
        {[400, 600, 800, 1000].map((k) => <option key={k} value={k}>≤ {k} kcal</option>)}
      </Select>
      {activeCount > 0 && <Button variant="ghost" onClick={() => setParams({}, { replace: true })}>{t('menu.clearFilters')}</Button>}
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 md:px-6">
      <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-4xl font-black">{current?.name ?? t('menu.title')}</h1>
          {current?.description && <p className="mt-1 text-muted">{current.description}</p>}
        </div>
        <div className="flex gap-2">
          <div className="relative flex-1 md:w-80">
            <Icon name="search" className="absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('menu.searchPlaceholder')} aria-label={t('nav.search')}
              className="h-11 w-full rounded-full border border-line bg-surface ps-10 pe-4 focus:border-brand focus:outline-none" />
          </div>
          <Button variant="outline" icon="filter" onClick={() => setFiltersOpen(true)} className="lg:hidden">{t('menu.filters')}{activeCount ? ` (${activeCount})` : ''}</Button>
          <Select aria-label={t('menu.sort')} value={sort} onChange={(e) => set('sort', e.target.value)} className="!w-auto">
            <option value="">{t('menu.sortDefault')}</option>
            <option value="popular">{t('menu.sortPopular')}</option>
            <option value="price_asc">{t('menu.sortPriceAsc')}</option>
            <option value="price_desc">{t('menu.sortPriceDesc')}</option>
            <option value="calories">{t('menu.sortCalories')}</option>
          </Select>
        </div>
      </header>

      <nav className="mb-6 flex gap-2 overflow-x-auto pb-1 scrollbar-none" aria-label="Categories">
        <Link to="/menu" className={cn('shrink-0 rounded-full px-4 py-2 text-sm font-semibold', !category ? 'bg-ink text-bg' : 'bg-surface-2')}>{t('common.all')}</Link>
        {(categories.data ?? []).map((c) => (
          <Link key={c.id} to={`/menu/${c.slug}`} className={cn('shrink-0 rounded-full px-4 py-2 text-sm font-semibold', category === c.slug ? 'bg-ink text-bg' : 'bg-surface-2')}>{c.name}</Link>
        ))}
      </nav>

      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        <aside className="hidden lg:block" aria-label={t('menu.filters')}>{filters}</aside>
        <div>
          {products.error ? <ErrorState message={products.error.message} onRetry={products.reload} /> : products.loading && !products.data ? (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <ProductCardSkeleton key={i} />)}</div>
          ) : (products.data ?? []).length === 0 ? (
            <EmptyState icon="search" title={t('menu.noResults')} action={<Button variant="outline" onClick={() => { setQ(''); setParams({}); }}>{t('menu.clearFilters')}</Button>} />
          ) : grouped ? (
            grouped.map(([name, items]) => (
              <section key={name} className="mb-10">
                <h2 className="mb-4 text-2xl font-black">{name}</h2>
                <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{items.map((p) => <ProductCard key={p.id} product={p} />)}</div>
              </section>
            ))
          ) : (
            <>
              <p className="mb-3 text-sm text-muted" aria-live="polite">{t('menu.results', { n: products.data!.length })}</p>
              <motion.div layout className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                <AnimatePresence>{products.data!.map((p) => <motion.div key={p.id} layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}><ProductCard product={p} /></motion.div>)}</AnimatePresence>
              </motion.div>
            </>
          )}
        </div>
      </div>
      <Drawer open={filtersOpen} onClose={() => setFiltersOpen(false)} title={t('menu.filters')} side="bottom">{filters}</Drawer>
    </div>
  );
}
