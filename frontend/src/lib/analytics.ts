import { useUi } from '@/store/ui';

/**
 * Provider-agnostic analytics. Events are queued and flushed in batches to registered providers.
 * Nothing is sent unless the visitor granted analytics consent. The first-party provider posts
 * to /api/v1/analytics/events (builder funnel, customisation behaviour); more providers (GA,
 * Plausible…) can be registered without touching call sites.
 */

export type EventName =
  | 'page_view' | 'builder_opened' | 'ingredient_added' | 'ingredient_removed' | 'ingredient_quantity_changed'
  | 'ingredient_reordered' | 'preset_applied' | 'surprise_me' | 'builder_completed' | 'builder_abandoned'
  | 'add_to_cart' | 'checkout_started' | 'order_completed' | 'build_shared' | 'search';

export interface AnalyticsEvent { name: EventName; product_id?: number | null; properties?: Record<string, unknown> }
export interface AnalyticsProvider { send(events: AnalyticsEvent[], sessionId: string): void | Promise<void> }

const SESSION_KEY = 'stack.sid';
const FLUSH_MS = 4000;
const providers: AnalyticsProvider[] = [];
let queue: AnalyticsEvent[] = [];
let timer: number | undefined;

function sessionId(): string {
  let id = sessionStorage.getItem(SESSION_KEY);
  if (!id) {
    id = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
    sessionStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

export const firstPartyProvider: AnalyticsProvider = {
  send(events, sid) {
    const body = JSON.stringify({ session_id: sid, events });
    const url = (import.meta.env.VITE_API_URL ?? '') + '/api/v1/analytics/events';
    // keepalive lets the final batch survive page unloads.
    void fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body, keepalive: true }).catch(() => undefined);
  },
};

export function registerProvider(p: AnalyticsProvider): void {
  providers.push(p);
}

export function track(name: EventName, props: Record<string, unknown> & { product_id?: number | null } = {}): void {
  if (import.meta.env.VITE_DEMO === '1') return;
  if (useUi.getState().analyticsConsent !== 'granted') return;
  const { product_id, ...properties } = props;
  queue.push({ name, product_id: product_id ?? null, properties });
  if (queue.length >= 20) flush();
  else if (!timer) timer = window.setTimeout(flush, FLUSH_MS);
}

export function flush(): void {
  window.clearTimeout(timer);
  timer = undefined;
  if (!queue.length) return;
  const batch = queue;
  queue = [];
  const sid = sessionId();
  providers.forEach((p) => void p.send(batch, sid));
}

registerProvider(firstPartyProvider);
window.addEventListener('pagehide', flush);
