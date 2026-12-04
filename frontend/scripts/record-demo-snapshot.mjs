/**
 * Records real API responses (EN + AR) into src/demo/snapshot.json for the static demo build
 * (VITE_DEMO=1). Run against a seeded local API:  node scripts/record-demo-snapshot.mjs
 */
import { writeFileSync } from 'node:fs';

const API = process.env.API ?? 'http://127.0.0.1:8100/api/v1';
const get = async (path, locale) => {
  const r = await fetch(API + path, { headers: { Accept: 'application/json', 'Accept-Language': locale } });
  if (!r.ok) throw new Error(`${path} → ${r.status}`);
  const j = await r.json();
  return j.meta ? { data: j.data, meta: j.meta } : { data: j.data };
};

const snapshot = { recorded_at: new Date().toISOString(), en: {}, ar: {} };
for (const locale of ['en', 'ar']) {
  const s = snapshot[locale];
  const put = async (path) => { s[path] = await get(path, locale); };
  for (const p of ['/restaurant', '/categories', '/products', '/allergens', '/offers', '/content/faq']) await put(p);
  for (const prod of s['/products'].data) {
    await put(`/products/${prod.slug}`);
    await put(`/products/${prod.slug}/builder`);
    await put(`/products/${prod.slug}/reviews`);
  }
}
// Realtime is not available in the static demo; tracking simulates progress instead.
snapshot.en['/restaurant'].data.realtime = null;
snapshot.ar['/restaurant'].data.realtime = null;
writeFileSync(new URL('../src/demo/snapshot.json', import.meta.url), JSON.stringify(snapshot));
console.log('recorded', Object.keys(snapshot.en).length, 'endpoints per locale');
