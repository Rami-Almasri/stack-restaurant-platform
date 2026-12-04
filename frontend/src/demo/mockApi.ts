/**
 * In-browser API used ONLY by the static portfolio demo (VITE_DEMO=1).
 *
 * Read endpoints replay responses recorded from the real Laravel API (src/demo/snapshot.json,
 * EN + AR). The cart and checkout are priced with the same client engine that is tested
 * against the server engine (shared/fixtures/pricing-cases.json). Orders are kept in
 * localStorage, and tracking simulates the kitchen moving the order forward.
 *
 * In the real app none of this exists: Laravel is the only source of truth for prices.
 */
import { resolve, type Resolved } from '@/builder/engine';
import { ApiError } from '@/lib/api';
import type { BuilderProduct, Cart, CartLine, Configuration, Order, OrderItem, OrderStatus, ProductCard, Quote, Restaurant } from '@/types/api';
import snapshot from './snapshot.json';

type Snap = Record<string, { data: unknown; meta?: unknown }>;
type Query = Record<string, unknown> | undefined;
interface Result { data: unknown; meta?: unknown; message?: string }

const CART_KEY = 'stack.demo.cart';
const ORDERS_KEY = 'stack.demo.orders';
const BUILDS_KEY = 'stack.demo.builds';
const SIGN_IN_DISABLED = 'Sign-in is disabled in this live demo. The full app ships customer accounts, a kitchen display and an admin dashboard.';

const locale = (): 'en' | 'ar' => (document.documentElement.lang === 'ar' ? 'ar' : 'en');
const snap = (): Snap => (snapshot as unknown as Record<'en' | 'ar', Snap>)[locale()];
const read = <T>(path: string): T => {
  const hit = snap()[path];
  if (!hit) throw new ApiError('Not found.', 404, 'not_found');
  return hit.data as T;
};
const load = <T>(key: string, fallback: T): T => {
  try { return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback; } catch { return fallback; }
};
const save = (key: string, v: unknown) => localStorage.setItem(key, JSON.stringify(v));
const uuid = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const restaurant = () => read<Restaurant>('/restaurant');
const products = () => read<ProductCard[]>('/products');
const builderById = (id: number): BuilderProduct => {
  const card = products().find((p) => p.id === id);
  if (!card) throw new ApiError('This item is no longer on the menu.', 422, 'product_unavailable');
  return read<BuilderProduct>(`/products/${card.slug}/builder`);
};

// ── Cart model ──────────────────────────────────────────────────────────────────────────
interface StoredItem { id: number; product_id: number; quantity: number; configuration: Configuration; notes: string | null; saved_for_later: boolean }
interface StoredCart { token: string; items: StoredItem[]; seq: number }

const getCart = (): StoredCart => load<StoredCart>(CART_KEY, { token: uuid(), items: [], seq: 1 });

const changesOf = (r: Resolved) => r.lines
  .filter((l) => ['added', 'removed', 'extra', 'reduced', 'chosen'].includes(l.change))
  .map((l) => ({ name: l.option.name, quantity: l.quantity, change: l.change as CartLine['changes'][number]['change'], step: l.group.step, price: l.total }));

function line(item: StoredItem): CartLine {
  const product = builderById(item.product_id);
  const card = products().find((p) => p.id === item.product_id)!;
  const r = resolve(product, item.configuration, item.quantity);
  return {
    id: item.id,
    product: { id: product.id, slug: product.slug, name: product.name, image: product.image, template: product.template, layout: product.layout, is_customizable: product.is_customizable, category_slug: card.category?.slug ?? null },
    quantity: item.quantity,
    configuration: r.configuration,
    notes: item.notes,
    unit_price: r.unitPrice,
    line_total: r.unitPrice * item.quantity,
    nutrition: r.nutrition,
    allergens: r.allergens,
    changes: changesOf(r),
    layers: r.layers,
    slots: r.slots.map((s) => ({ name: s.slotName, product: product.slots.find((x) => x.id === s.slotId)?.choices.find((c) => c.product_id === s.productId)?.product.name ?? '', changes: changesOf(s.resolved), layers: s.resolved.layers })),
    issues: r.issues,
  };
}

function quote(lines: CartLine[], ctx: Record<string, unknown>): Quote {
  const r = restaurant();
  const subtotal = lines.reduce((s, l) => s + (l.line_total ?? 0), 0);
  let fee = 0;
  let zone: Quote['delivery_zone'] = null;
  if (ctx.type === 'delivery') {
    const z = r.delivery_zones.find((x) => x.id === Number(ctx.zone_id)) ?? (ctx.latitude ? r.delivery_zones[0] : undefined);
    if (z) {
      zone = { id: z.id, name: z.name, fee: z.fee };
      fee = z.free_delivery_over !== null && subtotal >= z.free_delivery_over ? 0 : z.fee;
    }
  }
  const taxable = subtotal + (r.tax.on_delivery ? fee : 0);
  const tax = r.tax.inclusive ? Math.round((taxable * r.tax.rate_bps) / (10000 + r.tax.rate_bps)) : Math.round((taxable * r.tax.rate_bps) / 10000);
  const total = subtotal + fee + (r.tax.inclusive ? 0 : tax);
  const minimum = Math.max(r.min_order_amount, zone ? r.delivery_zones.find((x) => x.id === zone!.id)!.min_order_amount : 0);
  return {
    totals: { subtotal, discount: 0, delivery_fee: fee, delivery_discount: 0, tax, tax_rate_bps: r.tax.rate_bps, tax_inclusive: r.tax.inclusive, total },
    minimum_order: minimum,
    meets_minimum: subtotal >= minimum,
    coupon: null,
    coupon_error: null,
    delivery_zone: zone,
    delivery_error: ctx.type === 'delivery' && !zone ? { code: 'zone_required', message: 'Please choose a delivery area.' } : null,
  };
}

function presentCart(c: StoredCart, ctx: Record<string, unknown> = {}): Cart {
  const active = c.items.filter((i) => !i.saved_for_later).map(line);
  const saved = c.items.filter((i) => i.saved_for_later).map(line);
  return {
    token: c.token,
    items: active,
    saved_for_later: saved,
    item_count: active.reduce((s, l) => s + l.quantity, 0),
    coupon_code: null,
    quote: active.length ? quote(active, ctx) : null,
    has_issues: active.some((l) => l.issues.length > 0),
  };
}

function validated(productId: number, configuration: Configuration | null | undefined, quantity: number): Configuration {
  const product = builderById(productId);
  const r = resolve(product, configuration ?? product.default_configuration, quantity);
  if (r.issues.length) throw new ApiError(r.issues[0].message, 422, 'invalid_configuration', {}, r.issues);
  return r.configuration;
}

// ── Orders (simulated kitchen progress) ─────────────────────────────────────────────────
interface StoredOrder extends Omit<Order, 'status' | 'timeline'> { flow: OrderStatus[] }
const STEP_SECONDS = [0, 6, 14, 26, 38, 50];

function withProgress(o: StoredOrder): Order {
  const elapsed = (Date.now() - new Date(o.placed_at).getTime()) / 1000;
  const reached = o.flow.filter((_, i) => elapsed >= STEP_SECONDS[i]);
  const status = reached[reached.length - 1];
  const timeline = reached.map((s, i) => ({ status: s, at: new Date(new Date(o.placed_at).getTime() + STEP_SECONDS[i] * 1000).toISOString() }));
  const { flow: _flow, ...rest } = o;
  return { ...rest, status, timeline, can_cancel: false, payment_status: status === 'delivered' ? 'paid' : 'pending' };
}

function placeOrder(body: Record<string, unknown>): Order {
  const c = getCart();
  const lines = c.items.filter((i) => !i.saved_for_later).map(line);
  if (!lines.length) throw new ApiError('Your cart is empty.', 422, 'cart_empty');
  if (lines.some((l) => l.issues.length)) throw new ApiError(lines.find((l) => l.issues.length)!.issues[0].message, 422, 'invalid_configuration');
  const type = (body.type as Order['type']) ?? 'pickup';
  const q = quote(lines, { type, zone_id: body.delivery_zone_id, latitude: (body.address as { latitude?: number } | undefined)?.latitude });
  if (!q.meets_minimum) throw new ApiError('Add a little more to reach the minimum order.', 422, 'min_order');
  if (q.delivery_error) throw new ApiError(q.delivery_error.message, 422, 'zone_required');
  const orders = load<StoredOrder[]>(ORDERS_KEY, []);
  const r = restaurant();
  const now = new Date();
  const items: OrderItem[] = lines.map((l) => {
    const product = builderById(l.product.id);
    const res = resolve(product, l.configuration, l.quantity);
    const opts = res.lines.filter((x) => x.quantity > 0 || x.change === 'removed' || x.change === 'replaced').map((x) => ({
      option_id: x.option.id, ingredient_id: x.option.ingredient_id, step: x.group.step, name: x.option.name, quantity: x.quantity,
      default_quantity: x.option.is_default ? x.option.default_quantity : 0, unit_price: x.unitPrice, total_price: x.total, change: x.change,
    }));
    return {
      id: l.id, product_id: l.product.id, product_name: l.product.name, product_slug: l.product.slug, quantity: l.quantity,
      base_price: res.basePrice, options_price: res.optionsPrice, unit_price: res.unitPrice, line_total: res.unitPrice * l.quantity,
      calories: res.nutrition.calories, notes: l.notes, configuration: res.configuration, layout: product.layout,
      changes: opts.filter((o) => ['added', 'removed', 'extra', 'reduced', 'chosen'].includes(o.change)), options: opts, layers: res.layers,
      slots: l.slots.map((s) => ({ name: s.name, product_name: s.product, changes: [], layers: s.layers })), allergens: res.allergens,
    };
  });
  const order: StoredOrder = {
    id: Date.now(), number: String(1200 + orders.length + 1), tracking_token: uuid(), type,
    flow: type === 'delivery' ? ['pending', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'delivered'] : ['pending', 'confirmed', 'preparing', 'ready', 'delivered'],
    payment_method: 'cash', payment_status: 'pending', customer_name: String(body.customer_name ?? 'Guest'), customer_phone: String(body.customer_phone ?? ''),
    delivery_address: (body.address as Order['delivery_address']) ?? null, table_number: null, currency: r.currency,
    subtotal: q.totals.subtotal, discount_total: 0, delivery_fee: q.totals.delivery_fee, tax_total: q.totals.tax, total: q.totals.total,
    coupon_code: null, notes: (body.notes as string) ?? null, scheduled_for: null, placed_at: now.toISOString(),
    estimated_ready_at: new Date(now.getTime() + r.prep_time_minutes * 60000).toISOString(),
    estimated_delivery_at: type === 'delivery' ? new Date(now.getTime() + (r.prep_time_minutes + r.delivery_time_minutes) * 60000).toISOString() : null,
    cancellation_reason: null, can_cancel: false, checkout_url: null, items, reviewable: false,
  };
  save(ORDERS_KEY, [...orders, order]);
  save(CART_KEY, { ...c, items: c.items.filter((i) => i.saved_for_later) });
  return withProgress(order);
}

// ── Menu filtering (mirrors MenuService on the server) ──────────────────────────────────
function filterMenu(q: Query): ProductCard[] {
  const all = products();
  const term = String(q?.q ?? '').trim().toLowerCase();
  const list = (k: string) => ([] as string[]).concat((q?.[k] as string[] | string | undefined) ?? []);
  let out = all.filter((c) => {
    if (q?.category && c.category?.slug !== q.category) return false;
    for (const d of list('dietary')) {
      const ok = d === 'low_calorie' ? c.calories <= 500 : d === 'high_protein' ? c.protein_g >= 30 : c.dietary.includes(d as never);
      if (!ok) return false;
    }
    if (list('exclude_allergens').some((a) => c.allergens.includes(a))) return false;
    if (q?.max_calories && c.calories > Number(q.max_calories)) return false;
    return !term || `${c.name} ${c.short_description ?? ''} ${c.category?.name ?? ''}`.toLowerCase().includes(term);
  });
  const sort = q?.sort;
  if (sort === 'price_asc') out = [...out].sort((a, b) => a.price - b.price);
  if (sort === 'price_desc') out = [...out].sort((a, b) => b.price - a.price);
  if (sort === 'calories') out = [...out].sort((a, b) => a.calories - b.calories);
  if (sort === 'popular') out = [...out].sort((a, b) => Number(b.is_popular) - Number(a.is_popular));
  return out;
}

// ── Router ──────────────────────────────────────────────────────────────────────────────
export async function demoRequest(method: string, path: string, query: Query, body: unknown): Promise<Result> {
  await new Promise((r) => setTimeout(r, 120)); // feel like a network round trip
  const b = (body ?? {}) as Record<string, unknown>;
  const m = (re: RegExp) => path.match(re);
  let mm: RegExpMatchArray | null;

  if (method === 'GET') {
    if (path === '/products') return { data: filterMenu(query) };
    if (path === '/search') {
      const term = String(query?.q ?? '').toLowerCase();
      return { data: { products: filterMenu({ q: term }).slice(0, 8), categories: read<{ name: string }[]>('/categories').filter((c) => c.name.toLowerCase().includes(term)), ingredients: [] } };
    }
    if (path === '/seo') return { data: { title: 'STACK. — Build it your way', description: 'Live demo of the STACK. food builder.', canonical: location.href, image: '', type: 'website', robots: 'noindex', json_ld: [] } };
    if (path === '/cart') return { data: presentCart(getCart(), query ?? {}) };
    if ((mm = m(/^\/orders\/track\/(.+)$/))) {
      const o = load<StoredOrder[]>(ORDERS_KEY, []).find((x) => x.tracking_token === mm![1]);
      if (!o) throw new ApiError('Order not found.', 404, 'not_found');
      return { data: withProgress(o) };
    }
    if ((mm = m(/^\/builds\/(.+)$/))) {
      const build = load<Record<string, unknown>>(BUILDS_KEY, {})[mm[1]];
      if (!build) throw new ApiError('This shared creation lives in another browser — share links work across devices in the full app.', 404, 'not_found');
      return { data: build };
    }
    if (path.startsWith('/auth/') || path.startsWith('/me/') || path.startsWith('/admin/') || path.startsWith('/kitchen') || path.startsWith('/driver')) throw new ApiError(SIGN_IN_DISABLED, 401, 'unauthenticated');
    return { data: read(path), meta: snap()[path]?.meta };
  }

  // Writes
  if (path === '/cart/items' && method === 'POST') {
    const c = getCart();
    const qty = Math.max(1, Number(b.quantity ?? 1));
    const item: StoredItem = { id: c.seq, product_id: Number(b.product_id), quantity: qty, configuration: validated(Number(b.product_id), b.configuration as Configuration, qty), notes: (b.notes as string) ?? null, saved_for_later: false };
    const next = { ...c, seq: c.seq + 1, items: [...c.items, item] };
    save(CART_KEY, next);
    return { data: { ...presentCart(next), added_item_id: item.id } };
  }
  if ((mm = m(/^\/cart\/items\/(\d+)(\/duplicate)?$/))) {
    const c = getCart();
    const id = Number(mm[1]);
    const it = c.items.find((i) => i.id === id);
    if (!it) throw new ApiError('Not found.', 404, 'not_found');
    let items = c.items;
    let seq = c.seq;
    if (mm[2]) { items = [...items, { ...it, id: seq, saved_for_later: false }]; seq += 1; }
    else if (method === 'DELETE') items = items.filter((i) => i.id !== id);
    else {
      const qty = Number(b.quantity ?? it.quantity);
      const configuration = b.configuration || b.quantity ? validated(it.product_id, (b.configuration as Configuration) ?? it.configuration, qty) : it.configuration;
      items = items.map((i) => (i.id === id ? { ...i, quantity: qty, configuration, notes: b.notes !== undefined ? (b.notes as string | null) : i.notes, saved_for_later: b.saved_for_later !== undefined ? Boolean(b.saved_for_later) : i.saved_for_later } : i));
    }
    const next = { ...c, seq, items };
    save(CART_KEY, next);
    return { data: presentCart(next) };
  }
  if (path === '/cart/quote') return { data: presentCart(getCart(), b) };
  if (path === '/cart/coupon' || path === '/coupons/validate') {
    if (method === 'DELETE') return { data: presentCart(getCart()) };
    throw new ApiError('Promo codes are validated by the server in the full app — try WELCOME10 there.', 422, 'coupon_demo');
  }
  if (path === '/builder/price') {
    const product = builderById(Number(b.product_id));
    const r = resolve(product, b.configuration as Configuration, Number(b.quantity ?? 1));
    return { data: { valid: !r.issues.length, issues: r.issues, base_price: r.basePrice, options_price: r.optionsPrice, unit_price: r.unitPrice, nutrition: r.nutrition, allergens: r.allergens, configuration: r.configuration } };
  }
  if (path === '/builds') {
    const card = products().find((p) => p.id === Number(b.product_id))!;
    const token = Math.random().toString(36).slice(2, 14);
    const build = { id: Date.now(), name: (b.name as string) ?? card.name, share_token: token, is_favorite: false, configuration: validated(card.id, b.configuration as Configuration, 1), product: { id: card.id, slug: card.slug, name: card.name, image: null, category_slug: card.category?.slug ?? null }, author: null, created_at: new Date().toISOString() };
    save(BUILDS_KEY, { ...load(BUILDS_KEY, {}), [token]: build });
    return { data: build };
  }
  if (path === '/orders') return { data: placeOrder(b), message: 'Order placed.' };
  if (path.startsWith('/orders/track/')) throw new ApiError('Online payment is available in the full app.', 422, 'demo');
  if (path === '/analytics/events' || path === '/contact') return { data: null, message: 'Thanks — received (demo).' };
  if (path.startsWith('/auth/') || path.startsWith('/me/')) throw new ApiError(SIGN_IN_DISABLED, 422, 'demo');
  throw new ApiError('Not available in the live demo.', 404, 'not_found');
}
