import { motion } from 'motion/react';
import { Link } from 'react-router';
import { fadeUp, springs } from '@/animations/presets';
import { ProductCard, ProductCardSkeleton } from '@/components/food/ProductCard';
import { Button, Icon } from '@/components/ui';
import { FoodStack, toVisualLayers } from '@/food/FoodStack';
import { useApi } from '@/hooks/useApi';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useSeo } from '@/lib/seo';
import { useRestaurant } from '@/store/restaurant';
import type { Category, ProductCard as Card, ProductDetail, Review } from '@/types/api';

const HERO_PRODUCT = 'double-cheese-burger';

export default function Home() {
  const t = useT();
  useSeo();
  const restaurant = useRestaurant((s) => s.restaurant);
  const menu = useApi((s) => api.get<Card[]>('/products', undefined, s), []);
  const categories = useApi((s) => api.get<Category[]>('/categories', undefined, s), []);
  const hero = useApi((s) => api.get<ProductDetail>(`/products/${HERO_PRODUCT}`, undefined, s).catch(() => null), []);
  const reviews = useApi(() => api.page<Review[]>(`/products/classic-chicken/reviews`).then((r) => r.data).catch(() => [] as Review[]), []);
  const featured = (menu.data ?? []).filter((p) => p.is_featured).slice(0, 4);
  const popular = (menu.data ?? []).filter((p) => p.is_popular).slice(0, 4);
  const floating = hero.data?.layers.filter((l) => !['bun', 'bread'].includes(l.visual.shape)).slice(0, 4) ?? [];

  return (
    <>
      {/* ── Hero: the burger assembles itself, layer by layer ── */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_70%_40%,color-mix(in_oklab,var(--brand)_18%,transparent),transparent_60%)]" aria-hidden="true" />
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 pb-12 pt-10 md:grid-cols-2 md:px-6 md:pb-20 md:pt-16">
          <motion.div initial="initial" animate="animate" variants={{ animate: { transition: { staggerChildren: 0.08 } } }} className="order-2 md:order-1">
            <motion.p variants={fadeUp} className="mb-3 inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-sm font-semibold shadow-card">
              <span className={`size-2 rounded-full ${restaurant?.is_open ? 'bg-success' : 'bg-muted'}`} />{restaurant?.is_open ? t('status.open') : t('status.closed')}
            </motion.p>
            <motion.h1 variants={fadeUp} className="text-5xl font-black leading-[0.95] md:text-7xl">{t('home.heroTitle')}</motion.h1>
            <motion.p variants={fadeUp} className="mt-5 max-w-md text-lg text-muted">{t('home.heroSubtitle')}</motion.p>
            <motion.div variants={fadeUp} className="mt-8 flex flex-wrap gap-3">
              <Link to={`/build/${HERO_PRODUCT}`}><Button size="lg" icon="layers">{t('home.ctaBuild')}</Button></Link>
              <Link to="/menu"><Button size="lg" variant="outline">{t('home.ctaMenu')}</Button></Link>
            </motion.div>
          </motion.div>
          <div className="relative order-1 grid min-h-[360px] place-items-center md:order-2 md:min-h-[480px]">
            {floating.map((l, i) => (
              <motion.div key={l.option_id} aria-hidden="true" className="absolute hidden md:block"
                style={{ insetInlineStart: i % 2 ? '78%' : '2%', top: `${12 + i * 20}%` }}
                initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 0.9, scale: 1, y: [0, -8, 0] }}
                transition={{ opacity: { delay: 2.6 + i * 0.15 }, scale: { delay: 2.6 + i * 0.15, ...springs.bouncy }, y: { duration: 4 + i, repeat: Infinity, ease: 'easeInOut', delay: 3 } }}>
                <FoodStack layers={toVisualLayers([{ ...l, quantity: 1 }])} size="xs" />
              </motion.div>
            ))}
            {hero.data ? (
              <FoodStack layers={toVisualLayers(hero.data.layers)} size="xl" assemble autoRotate interactive label={hero.data.name} />
            ) : <div className="size-72 animate-pulse rounded-full bg-surface-2" />}
          </div>
        </div>
      </section>

      {/* ── Categories ── */}
      <section className="mx-auto max-w-7xl px-4 md:px-6">
        <h2 className="mb-4 text-2xl font-black">{t('home.categories')}</h2>
        <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-none">
          {(categories.data ?? []).map((c) => (
            <Link key={c.id} to={`/menu/${c.slug}`} className="shrink-0 rounded-2xl border border-line bg-surface px-5 py-4 font-semibold shadow-card transition hover:-translate-y-0.5 hover:border-brand">
              {c.name}<span className="ms-2 text-sm text-muted">{c.products_count}</span>
            </Link>
          ))}
        </div>
      </section>

      <ProductRow title={t('home.featured')} items={featured} loading={menu.loading} />

      {/* ── How it works ── */}
      <section className="mx-auto mt-16 max-w-7xl px-4 md:px-6">
        <div className="grid gap-6 rounded-[2rem] bg-ink p-8 text-bg md:grid-cols-[1fr_2fr] md:p-12">
          <h2 className="text-3xl font-black md:text-4xl">{t('home.howTitle')}</h2>
          <ol className="grid gap-4 sm:grid-cols-3">
            {[t('home.how1'), t('home.how2'), t('home.how3')].map((s, i) => (
              <motion.li key={i} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ ...springs.soft, delay: i * 0.1 }} className="rounded-2xl bg-white/5 p-5">
                <span className="text-4xl font-black text-brand">{i + 1}</span>
                <p className="mt-2 font-semibold">{s}</p>
              </motion.li>
            ))}
          </ol>
        </div>
      </section>

      <ProductRow title={t('home.popular')} items={popular} loading={menu.loading} />

      {/* ── Reviews (verified purchasers only) ── */}
      {(reviews.data?.length ?? 0) > 0 && (
        <section className="mx-auto mt-16 max-w-7xl px-4 md:px-6">
          <h2 className="mb-4 text-2xl font-black">{t('home.reviewsTitle')}</h2>
          <div className="grid gap-4 md:grid-cols-3">
            {reviews.data!.slice(0, 3).map((r) => (
              <figure key={r.id} className="rounded-2xl border border-line bg-surface p-5">
                <div className="flex gap-0.5 text-warning" aria-label={`${r.rating}/5`}>{Array.from({ length: r.rating }).map((_, i) => <Icon key={i} name="star" size={16} className="fill-warning" />)}</div>
                <blockquote className="mt-3">“{r.comment}”</blockquote>
                <figcaption className="mt-3 text-sm text-muted">{r.author} · ✓</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {/* ── Story + hours ── */}
      <section className="mx-auto mt-16 grid max-w-7xl gap-6 px-4 md:grid-cols-2 md:px-6">
        <div className="rounded-[2rem] border border-line bg-surface p-8">
          <h2 className="text-2xl font-black">{t('home.storyTitle')}</h2>
          <p className="mt-3 text-muted">{restaurant?.description}</p>
          <Link to="/about" className="mt-4 inline-flex items-center gap-1 font-semibold text-brand">{t('common.learnMore')} <Icon name="arrowRight" size={16} className="rtl:rotate-180" /></Link>
        </div>
        <div className="rounded-[2rem] border border-line bg-surface p-8">
          <h2 className="text-2xl font-black">{t('home.findUs')}</h2>
          <p className="mt-3 flex items-start gap-2 text-muted"><Icon name="mapPin" className="mt-0.5 shrink-0" />{restaurant?.contact.address}, {restaurant?.contact.city}</p>
          <p className="mt-2 flex items-center gap-2 text-muted"><Icon name="clock" />{restaurant ? `${restaurant.prep_time_minutes + restaurant.delivery_time_minutes}–${restaurant.prep_time_minutes + restaurant.delivery_time_minutes + 15} ${t('common.minutes', { n: '' }).trim()}` : ''}</p>
          <Link to="/build/classic-chicken" className="mt-6 inline-block"><Button icon="layers">{t('home.ctaBuild')}</Button></Link>
        </div>
      </section>
    </>
  );
}

function ProductRow({ title, items, loading }: { title: string; items: Card[]; loading: boolean }) {
  const t = useT();
  return (
    <section className="mx-auto mt-14 max-w-7xl px-4 md:px-6">
      <div className="mb-4 flex items-end justify-between">
        <h2 className="text-2xl font-black">{title}</h2>
        <Link to="/menu" className="text-sm font-semibold text-muted hover:text-ink">{t('common.viewAll')} →</Link>
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {loading && !items.length ? [0, 1, 2, 3].map((i) => <ProductCardSkeleton key={i} />) : items.map((p, i) => <ProductCard key={p.id} product={p} priority={i < 2} />)}
      </div>
    </section>
  );
}
