import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Button, ErrorState, Input, Modal, Price, Skeleton, Textarea } from '@/components/ui';
import { FoodStack } from '@/food/FoodStack';
import { useApi } from '@/hooks/useApi';
import { useT } from '@/i18n';
import { track } from '@/lib/analytics';
import { api, ApiError } from '@/lib/api';
import { useSeo } from '@/lib/seo';
import { useAuth } from '@/store/auth';
import { useCart } from '@/store/cart';
import { useCurrency } from '@/store/restaurant';
import { toast } from '@/store/toast';
import type { Allergen, BuilderProduct, Configuration, ProductDetail, SavedBuild } from '@/types/api';
import { resolve } from '@/builder/engine';
import { confetti, flyToCart } from './effects';
import { BuilderBar, FoodBuilder, useEngineMessages } from './FoodBuilder';

const draftKey = (slug: string) => `stack.draft.${slug}`;
const FIRST_BUILD_KEY = 'stack.firstBuildDone';

export function useAllergenNames(): Record<string, string> {
  const { data } = useApi((s) => api.get<Allergen[]>('/allergens', undefined, s), []);
  return useMemo(() => Object.fromEntries((data ?? []).map((a) => [a.code, a.name])), [data]);
}

export default function BuilderPage({ initial, sharedBy }: { initial?: { slug: string; configuration: Configuration }; sharedBy?: string | null }) {
  const params = useParams();
  const slug = initial?.slug ?? params.slug!;
  const [search] = useSearchParams();
  const itemId = Number(search.get('item')) || null;
  const t = useT();
  const navigate = useNavigate();
  const currency = useCurrency();
  const allergenNames = useAllergenNames();
  const messages = useEngineMessages();
  const { cart, add, update } = useCart();
  const user = useAuth((s) => s.user);
  const productApi = useApi((s) => api.get<BuilderProduct>(`/products/${slug}/builder`, undefined, s), [slug]);
  const product = productApi.data;
  const [config, setConfig] = useState<Configuration | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [serverIssues, setServerIssues] = useState<{ message: string; option_id?: number | null }[]>([]);
  const [crossSell, setCrossSell] = useState<ProductDetail | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const visualRef = useRef<HTMLDivElement>(null);
  const changed = useRef(false);
  const completed = useRef(false);

  useSeo({ title: product ? `${t('builder.title', { name: product.name })}` : undefined });

  // Initial configuration: cart item being edited → shared build → saved draft → defaults.
  useEffect(() => {
    if (!product || config) return;
    const line = itemId ? cart?.items.find((i) => i.id === itemId) ?? cart?.saved_for_later.find((i) => i.id === itemId) : null;
    if (line) {
      setConfig(line.configuration);
      setQuantity(line.quantity);
      setNotes(line.notes ?? '');
      return;
    }
    if (initial) return setConfig(initial.configuration);
    try {
      const draft = JSON.parse(sessionStorage.getItem(draftKey(slug)) ?? 'null') as { v: number; c: Configuration } | null;
      if (draft && draft.v === product.config_version) return setConfig(draft.c);
    } catch { /* ignore corrupt drafts */ }
    setConfig(product.default_configuration);
  }, [product, cart, itemId, initial, slug, config]);

  // Keep the build safe across reloads / network blips.
  useEffect(() => {
    if (product && config && !itemId) sessionStorage.setItem(draftKey(slug), JSON.stringify({ v: product.config_version, c: config }));
  }, [product, config, slug, itemId]);

  // Availability can change while building (someone bought the last avocado) → refresh on focus.
  useEffect(() => {
    const onFocus = () => void productApi.reload();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [productApi]);

  useEffect(() => () => {
    if (changed.current && !completed.current && product) track('builder_abandoned', { product_id: product.id });
  }, [product]);

  if (productApi.error && !product) return <div className="mx-auto max-w-2xl p-6"><ErrorState message={productApi.error.status === 404 ? t('menu.unavailable') : productApi.error.message} onRetry={productApi.reload} /></div>;
  if (!product || !config) {
    return (
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 lg:grid-cols-[1fr_440px]">
        <Skeleton className="aspect-square w-full rounded-[2rem]" />
        <div className="space-y-3">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-16" />)}</div>
      </div>
    );
  }

  const resolved = resolve(product, config, quantity, messages);
  const blocking = resolved.issues.length > 0 || !product.available;

  const onChange = (c: Configuration) => {
    changed.current = true;
    setServerIssues([]);
    setConfig(c);
  };

  const submit = async () => {
    setBusy(true);
    setServerIssues([]);
    try {
      if (itemId) {
        await update(itemId, { configuration: resolved.configuration, quantity, notes: notes || null });
        toast.success(t('builder.updateCart'));
        navigate('/cart');
      } else {
        await Promise.all([add(product.id, resolved.configuration, quantity, notes), flyToCart(visualRef.current)]);
        completed.current = true;
        track('builder_completed', { product_id: product.id, options: resolved.configuration.options.length });
        sessionStorage.removeItem(draftKey(slug));
        if (!localStorage.getItem(FIRST_BUILD_KEY) && resolved.lines.some((l) => ['added', 'extra', 'removed'].includes(l.change))) {
          localStorage.setItem(FIRST_BUILD_KEY, '1');
          confetti();
        }
        toast.success(t('builder.added'), { label: t('cart.checkout'), onClick: () => navigate('/checkout') });
        api.get<ProductDetail>(`/products/${slug}`).then((d) => d.recommendations.length && setCrossSell(d)).catch(() => undefined);
      }
    } catch (e) {
      const err = e as ApiError;
      setServerIssues(err.issues.length ? err.issues : [{ message: err.message }]);
      if (err.issues.some((i) => i.code === 'ingredient_unavailable' || i.code === 'option_unknown')) void productApi.reload();
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    try {
      const build = await api.post<SavedBuild>('/builds', { product_id: product.id, configuration: resolved.configuration, name: product.name });
      const url = `${window.location.origin}/b/${build.share_token}`;
      track('build_shared', { product_id: product.id });
      if (navigator.share) await navigator.share({ title: t('builder.sharedTitle'), url }).catch(() => undefined);
      else { await navigator.clipboard.writeText(url); toast.success(t('common.copied')); }
    } catch (e) { toast.error((e as ApiError).message); }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 pb-36 pt-6 md:px-6">
      <nav className="mb-4 flex items-center justify-between gap-3 text-sm" aria-label="Breadcrumb">
        <Link to="/menu" className="text-muted hover:text-ink">← {t('nav.menu')}</Link>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" icon="share" onClick={share}>{t('builder.share')}</Button>
          <Button size="sm" variant="ghost" icon="heart" onClick={() => (user ? setSaveOpen(true) : navigate(`/login?next=/build/${slug}`))}>{t('builder.save')}</Button>
        </div>
      </nav>
      <header className="mb-6">
        {sharedBy && <p className="mb-1 text-sm font-semibold text-brand">{t('builder.sharedBy', { name: sharedBy })}</p>}
        <h1 className="text-3xl font-black md:text-4xl">{t('builder.title', { name: product.name })}</h1>
        {product.description && <p className="mt-1 max-w-2xl text-muted">{product.description}</p>}
      </header>

      <FoodBuilder product={product} configuration={config} onChange={onChange} currency={currency} allergenNames={allergenNames} visualRef={visualRef} serverIssues={serverIssues} />

      <div className="mx-auto mt-8 max-w-xl lg:ms-auto lg:me-0">
        <Textarea label={t('builder.notes')} placeholder={t('builder.notesPlaceholder')} value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} rows={2} />
      </div>

      <BuilderBar price={resolved.unitPrice} calories={resolved.nutrition.calories} quantity={quantity} onQuantity={setQuantity}
        actionLabel={itemId ? t('builder.updateCart') : t('builder.addToCart')} onAction={submit} busy={busy} disabled={blocking}
        extra={product.compare_at_price ? <s className="hidden text-sm text-muted sm:inline"><Price value={product.compare_at_price} /></s> : undefined} />

      <Modal open={!!crossSell} onClose={() => setCrossSell(null)} title={t('product.related')}>
        <ul className="grid grid-cols-2 gap-3">
          {crossSell?.recommendations.slice(0, 4).map((p) => (
            <li key={p.id}>
              <Link to={p.is_customizable ? `/build/${p.slug}` : `/menu/${p.category?.slug}/${p.slug}`} onClick={() => setCrossSell(null)} className="block rounded-2xl border border-line p-3 hover:border-brand">
                <div className="grid h-24 place-items-center"><FoodStack layers={p.preview_layers.map((l, i) => ({ id: i, name: '', quantity: l.quantity, visual: l.visual }))} layout={p.layout} size="xs" /></div>
                <p className="mt-2 font-semibold">{p.name}</p>
                <Price value={p.price} className="text-sm text-muted" />
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setCrossSell(null)}>{t('cart.continue')}</Button>
          <Button onClick={() => navigate('/checkout')}>{t('cart.checkout')}</Button>
        </div>
      </Modal>

      <SaveBuildModal open={saveOpen} onClose={() => setSaveOpen(false)} productId={product.id} configuration={resolved.configuration} defaultName={product.name} />
    </div>
  );
}

function SaveBuildModal({ open, onClose, productId, configuration, defaultName }: { open: boolean; onClose: () => void; productId: number; configuration: Configuration; defaultName: string }) {
  const t = useT();
  const [name, setName] = useState(defaultName);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await api.post('/me/builds', { product_id: productId, name, configuration });
      toast.success(t('builder.saved'));
      onClose();
    } catch (e) { toast.error((e as ApiError).message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={t('builder.saveName')} size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button onClick={save} loading={busy} disabled={!name.trim()}>{t('common.save')}</Button></>}>
      <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} label={t('builder.saveName')} autoFocus />
    </Modal>
  );
}
