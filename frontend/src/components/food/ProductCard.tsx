import { motion } from 'motion/react';
import { Link } from 'react-router';
import { springs } from '@/animations/presets';
import { Badge, Icon, Price } from '@/components/ui';
import { FoodStack } from '@/food/FoodStack';
import { useT } from '@/i18n';
import type { ProductCard as Card } from '@/types/api';

/** Menu card with a live mini render of the default build. */
export function ProductCard({ product, priority = false }: { product: Card; priority?: boolean }) {
  const t = useT();
  const href = `/menu/${product.category?.slug}/${product.slug}`;
  const layers = product.preview_layers.map((l, i) => ({ id: i, name: l.kind ?? '', quantity: l.quantity, visual: l.visual }));
  return (
    <motion.article whileHover={{ y: -4 }} transition={springs.soft} className="group relative flex flex-col overflow-hidden rounded-[1.75rem] border border-line bg-surface shadow-card">
      <Link to={href} className="relative grid h-48 place-items-center bg-[radial-gradient(circle_at_50%_40%,color-mix(in_oklab,var(--brand)_10%,var(--surface))_0%,var(--surface-2)_75%)]" aria-label={product.name}>
        {product.image ? (
          <img src={product.image.src} srcSet={product.image.srcset ?? undefined} sizes="(max-width: 640px) 90vw, 320px" alt="" loading={priority ? 'eager' : 'lazy'} decoding="async" className="h-full w-full object-cover" />
        ) : layers.length ? (
          <div className="transition-transform duration-300 group-hover:scale-105"><FoodStack layers={layers} layout={product.layout} size="sm" /></div>
        ) : <Icon name="bag" size={36} className="text-muted" />}
        <div className="absolute start-3 top-3 flex flex-wrap gap-1">
          {product.is_popular && <Badge tone="dark">{t('badge.popular')}</Badge>}
          {product.is_new && <Badge tone="brand">{t('badge.new')}</Badge>}
          {!product.available && <Badge tone="danger">{t('badge.soldOut')}</Badge>}
        </div>
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-lg font-bold leading-tight"><Link to={href} className="hover:text-brand">{product.name}</Link></h3>
          {product.rating && <span className="flex shrink-0 items-center gap-0.5 text-sm font-semibold"><Icon name="star" size={14} className="fill-warning text-warning" />{product.rating.average}</span>}
        </div>
        {product.short_description && <p className="line-clamp-2 text-sm text-muted">{product.short_description}</p>}
        <div className="flex flex-wrap gap-1 text-[11px] text-muted">
          <span>{t('common.kcal', { n: product.calories })}</span>
          {product.dietary.map((d) => <span key={d}>· {t(`diet.${d}`)}</span>)}
        </div>
        <div className="mt-auto flex items-center justify-between pt-2">
          <div className="flex items-baseline gap-2">
            <Price value={product.price} className="text-lg font-black" />
            {product.compare_at_price && product.compare_at_price > product.price && <s className="text-sm text-muted"><Price value={product.compare_at_price} /></s>}
          </div>
          <Link to={product.is_customizable ? `/build/${product.slug}` : href}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-bg transition hover:bg-brand aria-disabled:pointer-events-none aria-disabled:opacity-40" aria-disabled={!product.available}>
            {product.is_customizable ? <><Icon name="layers" size={16} />{t('menu.buildThis')}</> : t('menu.addToCart')}
          </Link>
        </div>
      </div>
    </motion.article>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-[1.75rem] border border-line bg-surface">
      <div className="h-48 animate-pulse bg-surface-2" />
      <div className="space-y-2 p-4"><div className="h-5 w-2/3 animate-pulse rounded bg-surface-2" /><div className="h-4 w-full animate-pulse rounded bg-surface-2" /><div className="h-10 w-1/2 animate-pulse rounded-full bg-surface-2" /></div>
    </div>
  );
}
