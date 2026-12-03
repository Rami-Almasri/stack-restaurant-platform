import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Icon, Modal, Price, Spinner, useDebounced } from '@/components/ui';
import { useT } from '@/i18n';
import { track } from '@/lib/analytics';
import { api } from '@/lib/api';
import type { Category, ProductCard } from '@/types/api';

interface Results { products: ProductCard[]; categories: Category[]; ingredients: { id: number; name: string; kind: string }[] }

/** Global search (⌘K): products, categories, ingredients — typo tolerant on the server. */
export function SearchOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const [q, setQ] = useState('');
  const debounced = useDebounced(q.trim(), 220);
  const [results, setResults] = useState<Results | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (debounced.length < 2) return setResults(null);
    const ctrl = new AbortController();
    setLoading(true);
    api.get<Results>('/search', { q: debounced }, ctrl.signal).then((r) => { setResults(r); track('search', { q: debounced }); }).catch(() => undefined).finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [debounced]);

  const close = () => { setQ(''); onClose(); };

  return (
    <Modal open={open} onClose={close} title={t('nav.search')}>
      <div className="relative">
        <Icon name="search" className="absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('menu.searchPlaceholder')} aria-label={t('nav.search')}
          className="h-12 w-full rounded-xl border border-line bg-surface ps-10 pe-10 text-base focus:border-brand focus:outline-none" />
        {loading && <Spinner className="absolute end-3 top-1/2 -translate-y-1/2 text-brand" />}
      </div>
      {results && (
        <div className="mt-4 space-y-4">
          {results.products.length === 0 && results.categories.length === 0 && <p className="py-6 text-center text-muted">{t('menu.noResults')}</p>}
          {results.categories.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {results.categories.map((c) => <Link key={c.id} to={`/menu/${c.slug}`} onClick={close} className="rounded-full bg-surface-2 px-3 py-1.5 text-sm font-semibold">{c.name}</Link>)}
            </div>
          )}
          <ul className="divide-y divide-line">
            {results.products.map((p) => (
              <li key={p.id}>
                <Link to={`/menu/${p.category?.slug}/${p.slug}`} onClick={close} className="flex items-center justify-between gap-3 py-3 hover:text-brand">
                  <span><span className="font-semibold">{p.name}</span><span className="block text-sm text-muted">{p.short_description}</span></span>
                  <Price value={p.price} className="font-bold" />
                </Link>
              </li>
            ))}
          </ul>
          {results.ingredients.length > 0 && (
            <p className="text-sm text-muted">{results.ingredients.map((i) => i.name).join(' · ')}</p>
          )}
        </div>
      )}
    </Modal>
  );
}
