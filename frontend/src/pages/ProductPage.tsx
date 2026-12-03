import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ProductCard } from '@/components/food/ProductCard';
import { Badge, Button, ErrorState, Icon, Price, Skeleton } from '@/components/ui';
import { FoodStack, toVisualLayers } from '@/food/FoodStack';
import { useAllergenNames } from '@/features/builder/BuilderPage';
import { useApi } from '@/hooks/useApi';
import { useT } from '@/i18n';
import { api, ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/money';
import { useSeo } from '@/lib/seo';
import { useAuth } from '@/store/auth';
import { useCart } from '@/store/cart';
import { toast } from '@/store/toast';
import type { BuilderProduct, ProductDetail, Review } from '@/types/api';

export default function ProductPage() {
  const { product: slug, category } = useParams();
  const t = useT();
  const navigate = useNavigate();
  const user = useAuth((s) => s.user);
  const add = useCart((s) => s.add);
  const allergenNames = useAllergenNames();
  const { data: p, error, reload } = useApi((s) => api.get<ProductDetail>(`/products/${slug}`, undefined, s), [slug]);
  const reviews = useApi(() => api.page<Review[]>(`/products/${slug}/reviews`), [slug]);
  const [busy, setBusy] = useState(false);
  useSeo({ title: p?.seo.title ?? undefined });

  if (error) return <div className="mx-auto max-w-xl p-6"><ErrorState message={error.status === 404 ? t('common.notFound') : error.message} onRetry={reload} /></div>;
  if (!p) return <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-2"><Skeleton className="aspect-square" /><div className="space-y-3"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-24" /><Skeleton className="h-12 w-1/2" /></div></div>;

  const quickAdd = async () => {
    setBusy(true);
    try {
      const builder = await api.get<BuilderProduct>(`/products/${p.slug}/builder`);
      await add(p.id, builder.default_configuration, 1);
      toast.success(t('builder.added'), { label: t('cart.checkout'), onClick: () => navigate('/checkout') });
    } catch (e) { toast.error((e as ApiError).message); } finally { setBusy(false); }
  };
  const favorite = async () => {
    if (!user) return navigate(`/login?next=/menu/${category}/${slug}`);
    try {
      const r = await api.post<{ favorite: boolean }>(`/me/favorites/${p.id}`);
      toast.success(r.favorite ? '♥' : '♡');
    } catch (e) { toast.error((e as ApiError).message); }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-6">
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted">
        <Link to="/menu" className="hover:text-ink">{t('nav.menu')}</Link> / <Link to={`/menu/${p.category?.slug}`} className="hover:text-ink">{p.category?.name}</Link> / <span className="text-ink">{p.name}</span>
      </nav>
      <div className="grid gap-10 md:grid-cols-2">
        <div className="rounded-[2rem] bg-[radial-gradient(circle_at_50%_40%,color-mix(in_oklab,var(--brand)_14%,var(--surface))_0%,var(--surface-2)_75%)] py-10">
          {p.image ? <img src={p.image.src} srcSet={p.image.srcset ?? undefined} alt={p.name} className="mx-auto max-h-96 object-contain" /> : <FoodStack layers={toVisualLayers(p.layers)} layout={p.layout} size="lg" interactive autoRotate />}
        </div>
        <div>
          <div className="flex flex-wrap gap-1.5">
            {p.is_popular && <Badge tone="dark">{t('badge.popular')}</Badge>}
            {p.is_new && <Badge tone="brand">{t('badge.new')}</Badge>}
            {p.dietary.map((d) => <Badge key={d}>{t(`diet.${d}`)}</Badge>)}
          </div>
          <h1 className="mt-3 text-4xl font-black">{p.name}</h1>
          {p.rating && <p className="mt-1 flex items-center gap-1 text-sm"><Icon name="star" size={16} className="fill-warning text-warning" /><strong>{p.rating.average}</strong><span className="text-muted">({p.rating.count})</span></p>}
          <p className="mt-4 text-lg text-muted">{p.description}</p>
          <div className="mt-6 flex items-baseline gap-3">
            <Price value={p.price} className="text-3xl font-black" />
            {p.compare_at_price && <s className="text-muted"><Price value={p.compare_at_price} /></s>}
            <span className="text-sm text-muted">{t('common.kcal', { n: p.calories })} · {t('product.prepTime', { n: p.prep_time_minutes })}</span>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            {p.is_customizable && <Link to={`/build/${p.slug}`}><Button size="lg" icon="layers" disabled={!p.available}>{t('product.startBuilding')}</Button></Link>}
            <Button size="lg" variant={p.is_customizable ? 'outline' : 'primary'} icon="cart" loading={busy} disabled={!p.available} onClick={quickAdd}>{t('menu.addToCart')}</Button>
            <Button size="lg" variant="ghost" icon="heart" onClick={favorite} aria-label="Favorite" />
          </div>

          <section className="mt-8">
            <h2 className="mb-2 font-bold">{t('product.ingredients')}</h2>
            <ul className="flex flex-wrap gap-2">{p.ingredients.map((i) => <li key={i.name} className="rounded-full bg-surface-2 px-3 py-1 text-sm">{i.name}{i.quantity > 1 ? ` ×${i.quantity}` : ''}</li>)}</ul>
          </section>
          <section className="mt-6 grid grid-cols-4 gap-2 text-center">
            {([['kcal', p.nutrition.calories, ''], [t('product.protein'), p.nutrition.protein_g, 'g'], [t('product.carbs'), p.nutrition.carbs_g, 'g'], [t('product.fat'), p.nutrition.fat_g, 'g']] as const).map(([l, v, u]) => (
              <div key={l} className="rounded-2xl bg-surface-2 p-3"><div className="text-xl font-black tabular">{v}{u}</div><div className="text-xs text-muted">{l}</div></div>
            ))}
          </section>
          {p.allergens.length > 0 && (
            <section className="mt-6 rounded-2xl border border-line p-4 text-sm">
              <h2 className="font-bold">{t('product.allergens')}</h2>
              <p className="mt-1">{p.allergens.map((a) => allergenNames[a] ?? a).join(', ')}</p>
              <p className="mt-2 text-xs text-muted">{t('product.allergenNote')}</p>
            </section>
          )}
        </div>
      </div>

      <section className="mt-14">
        <h2 className="mb-4 text-2xl font-black">{t('product.reviews')}</h2>
        {(reviews.data?.data.length ?? 0) === 0 ? <p className="text-muted">{t('product.noReviews')}</p> : (
          <ul className="grid gap-4 md:grid-cols-2">
            {reviews.data!.data.map((r) => (
              <li key={r.id} className="rounded-2xl border border-line bg-surface p-4">
                <div className="flex items-center justify-between"><span className="flex gap-0.5" aria-label={`${r.rating}/5`}>{Array.from({ length: 5 }).map((_, i) => <Icon key={i} name="star" size={14} className={i < r.rating ? 'fill-warning text-warning' : 'text-line'} />)}</span><span className="text-xs text-muted">{formatDateTime(r.created_at, { dateStyle: 'medium' })}</span></div>
                {r.comment && <p className="mt-2">{r.comment}</p>}
                <p className="mt-2 text-xs text-muted">{r.author} · ✓</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {p.recommendations.length > 0 && (
        <section className="mt-14">
          <h2 className="mb-4 text-2xl font-black">{t('product.related')}</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{p.recommendations.map((r) => <ProductCard key={r.id} product={r} />)}</div>
        </section>
      )}
    </div>
  );
}
