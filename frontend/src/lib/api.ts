import type { ApiEnvelope, PageMeta } from '@/types/api';

/**
 * Thin fetch client for the Laravel API (/api/v1). Handles the response envelope, auth token,
 * guest cart token, locale and consistent errors. No business logic lives here.
 */

const BASE = (import.meta.env.VITE_API_URL ?? '') + '/api/v1';
const TOKEN_KEY = 'stack.token';
const CART_KEY = 'stack.cart';

export class ApiError extends Error {
  status: number;
  code: string | null;
  errors: Record<string, string[]>;
  issues: { code: string; message: string; option_id?: number | null }[];

  constructor(
    message: string,
    status: number,
    code: string | null = null,
    errors: Record<string, string[]> = {},
    issues: { code: string; message: string; option_id?: number | null }[] = [],
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.errors = errors;
    this.issues = issues;
  }

  get isNetwork(): boolean {
    return this.status === 0;
  }

  /** First validation message for a field, for inline form errors. */
  field(name: string): string | undefined {
    return this.errors[name]?.[0];
  }
}

export const session = {
  token: (): string | null => localStorage.getItem(TOKEN_KEY),
  setToken: (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY)),
  cartToken: (): string | null => localStorage.getItem(CART_KEY),
  setCartToken: (t: string | null) => (t ? localStorage.setItem(CART_KEY, t) : localStorage.removeItem(CART_KEY)),
  locale: (): string => document.documentElement.lang || 'en',
};

type Query = Record<string, string | number | boolean | null | undefined | (string | number)[]>;

function buildUrl(path: string, query?: Query): string {
  const url = new URL(BASE + path, window.location.origin);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === '') continue;
      if (Array.isArray(v)) v.forEach((item) => url.searchParams.append(`${k}[]`, String(item)));
      else url.searchParams.set(k, String(v));
    }
  }
  return url.toString();
}

interface RequestOptions {
  query?: Query;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<{ data: T; meta?: PageMeta; message?: string }> {
  // Static portfolio demo only: an in-browser API (tree-shaken out of normal builds).
  if (import.meta.env.VITE_DEMO === '1') {
    const { demoRequest } = await import('@/demo/mockApi');
    return demoRequest(method, path, opts.query, opts.body) as Promise<{ data: T; meta?: PageMeta; message?: string }>;
  }
  const headers: Record<string, string> = { Accept: 'application/json', 'Accept-Language': session.locale(), ...opts.headers };
  const token = session.token();
  if (token) headers.Authorization = `Bearer ${token}`;
  const cart = session.cartToken();
  if (cart) headers['X-Cart-Token'] = cart;

  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) body = opts.body;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), { method, headers, body, signal: opts.signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError('You seem to be offline. Check your connection and try again.', 0, 'network');
  }

  const json = (await res.json().catch(() => null)) as (ApiEnvelope<T> & { code?: string; errors?: Record<string, string[]>; issues?: ApiError['issues'] }) | null;

  if (res.status === 401 && token) {
    session.setToken(null);
    window.dispatchEvent(new CustomEvent('stack:unauthenticated'));
  }
  if (!res.ok || !json || json.success === false) {
    throw new ApiError(json?.message ?? `Request failed (${res.status})`, res.status, json?.code ?? null, json?.errors ?? {}, json?.issues ?? []);
  }
  return { data: json.data, meta: json.meta, message: json.message };
}

export const api = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) => request<T>('GET', path, { query, signal }).then((r) => r.data),
  page: <T>(path: string, query?: Query) => request<T>('GET', path, { query }),
  post: <T>(path: string, body?: unknown, headers?: Record<string, string>) => request<T>('POST', path, { body, headers }).then((r) => r.data),
  postWithMessage: <T>(path: string, body?: unknown, headers?: Record<string, string>) => request<T>('POST', path, { body, headers }),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, { body }).then((r) => r.data),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, { body }).then((r) => r.data),
  delete: <T>(path: string, body?: unknown) => request<T>('DELETE', path, { body }).then((r) => r.data),
  /** Absolute URL for downloads (CSV exports need the bearer token, so use download()). */
  url: buildUrl,
  async download(path: string, query: Query, filename: string): Promise<void> {
    const res = await fetch(buildUrl(path, query), { headers: { Authorization: `Bearer ${session.token() ?? ''}`, 'Accept-Language': session.locale() } });
    if (!res.ok) throw new ApiError('Download failed', res.status);
    const blob = await res.blob();
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename });
    a.click();
    URL.revokeObjectURL(a.href);
  },
};

/** Absolute storefront URL for a route (accounts for the demo's base path). */
export function appUrl(path: string): string {
  return `${window.location.origin}${import.meta.env.VITE_DEMO === '1' ? '/demos/stack' : ''}${path}`;
}

/** Client-generated idempotency key, stable for one checkout attempt. */
export function newIdempotencyKey(): string {
  return crypto.randomUUID ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
