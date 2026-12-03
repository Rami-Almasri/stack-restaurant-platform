import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { api } from '@/lib/api';
import type { SeoMeta } from '@/types/api';

/**
 * Applies Laravel-provided SEO metadata (title, description, canonical, OG, JSON-LD) to the
 * document head on client-side navigation. In production the same tags are already in the HTML
 * that Laravel served, so crawlers never depend on this running.
 */
export function useSeo(override?: { title?: string; description?: string }): void {
  const { pathname } = useLocation();

  useEffect(() => {
    const ctrl = new AbortController();
    api.get<SeoMeta>('/seo', { path: pathname }, ctrl.signal).then((m) => apply({ ...m, ...stripEmpty(override) })).catch(() => {
      if (override?.title) document.title = override.title;
    });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, override?.title, override?.description]);
}

function stripEmpty<T extends object>(o?: T): Partial<T> {
  return Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v)) as Partial<T>;
}

function setMeta(attr: 'name' | 'property', key: string, value: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.content = value;
}

function apply(m: SeoMeta): void {
  document.title = m.title;
  setMeta('name', 'description', m.description);
  setMeta('name', 'robots', m.robots);
  setMeta('property', 'og:title', m.title);
  setMeta('property', 'og:description', m.description);
  setMeta('property', 'og:type', m.type);
  setMeta('property', 'og:url', m.canonical);
  setMeta('property', 'og:image', m.image);
  setMeta('name', 'twitter:card', 'summary_large_image');
  setMeta('name', 'twitter:title', m.title);
  setMeta('name', 'twitter:description', m.description);
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = Object.assign(document.createElement('link'), { rel: 'canonical' });
    document.head.appendChild(link);
  }
  link.href = m.canonical;
  document.head.querySelectorAll('script[data-seo-ld]').forEach((s) => s.remove());
  for (const ld of m.json_ld) {
    const s = document.createElement('script');
    s.type = 'application/ld+json';
    s.dataset.seoLd = '1';
    s.textContent = JSON.stringify(ld);
    document.head.appendChild(s);
  }
}
