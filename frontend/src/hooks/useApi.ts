import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';
import { ApiError } from '@/lib/api';

export interface ApiState<T> {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  reload: () => Promise<void>;
  setData: (updater: T | ((prev: T | null) => T)) => void;
}

/** Minimal data hook: fetch on deps change, keep last good data on refresh, expose reload. */
export function useApi<T>(fetcher: (signal: AbortSignal) => Promise<T>, deps: DependencyList, enabled = true): ApiState<T> {
  const [data, setDataState] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(enabled);
  const ctrl = useRef<AbortController | null>(null);
  const fn = useRef(fetcher);
  fn.current = fetcher;

  const run = useCallback(async () => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setLoading(true);
    try {
      const result = await fn.current(c.signal);
      if (!c.signal.aborted) {
        setDataState(result);
        setError(null);
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError' && !c.signal.aborted) setError(e instanceof ApiError ? e : new ApiError((e as Error).message, 0));
    } finally {
      if (!c.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void run();
    return () => ctrl.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled]);

  const setData = useCallback((u: T | ((prev: T | null) => T)) => setDataState((prev) => (typeof u === 'function' ? (u as (p: T | null) => T)(prev) : u)), []);
  return { data, error, loading, reload: run, setData };
}
