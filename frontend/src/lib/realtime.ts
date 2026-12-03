import { useEffect, useRef, useState } from 'react';
import type Echo from 'laravel-echo';
import { api, session } from '@/lib/api';
import { useRestaurant } from '@/store/restaurant';

/**
 * Realtime via Laravel Reverb (Pusher protocol). Loaded lazily so storefront pages don't pay for
 * the websocket client. When the socket is unavailable, callers fall back to polling — order
 * tracking and the kitchen board keep working either way.
 */
let echoPromise: Promise<Echo<'reverb'> | null> | null = null;

export function getEcho(): Promise<Echo<'reverb'> | null> {
  const cfg = useRestaurant.getState().restaurant?.realtime;
  if (!cfg) return Promise.resolve(null);
  echoPromise ??= Promise.all([import('laravel-echo'), import('pusher-js')]).then(([{ default: EchoCtor }, { default: Pusher }]) => {
    (window as unknown as { Pusher: unknown }).Pusher = Pusher;
    return new EchoCtor({
      broadcaster: 'reverb',
      key: cfg.key,
      wsHost: cfg.host,
      wsPort: cfg.port,
      wssPort: cfg.port,
      forceTLS: cfg.scheme === 'https',
      enabledTransports: ['ws', 'wss'],
      authorizer: (channel: { name: string }) => ({
        authorize: (socketId: string, callback: (error: Error | null, data: never) => void) => {
          fetch((import.meta.env.VITE_API_URL ?? '') + '/api/broadcasting/auth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${session.token() ?? ''}` },
            body: JSON.stringify({ socket_id: socketId, channel_name: channel.name }),
          }).then(async (r) => (r.ok ? callback(null, (await r.json()) as never) : callback(new Error('auth failed'), null as never)))
            .catch((e: Error) => callback(e, null as never));
        },
      }),
    }) as Echo<'reverb'>;
  }).catch(() => null);
  return echoPromise;
}

export type Connection = 'live' | 'polling';

/**
 * Subscribe to a channel event, with automatic polling fallback.
 * @param channel e.g. "order.<token>" (public) or "private:kitchen.1"
 */
export function useRealtime<T>(channel: string | null, event: string, onMessage: (data: T) => void, poll: () => void, pollMs = 8000): Connection {
  const [mode, setMode] = useState<Connection>('polling');
  const handler = useRef(onMessage);
  const poller = useRef(poll);
  handler.current = onMessage;
  poller.current = poll;

  useEffect(() => {
    if (!channel) return;
    let cancelled = false;
    let leave: (() => void) | undefined;

    void getEcho().then((echo) => {
      if (!echo || cancelled) return;
      const isPrivate = channel.startsWith('private:');
      const name = isPrivate ? channel.slice(8) : channel;
      const ch = isPrivate ? echo.private(name) : echo.channel(name);
      ch.listen(`.${event}`, (data: T) => handler.current(data));
      const conn = (echo.connector as unknown as { pusher: { connection: { state: string; bind: (e: string, cb: () => void) => void } } }).pusher.connection;
      const sync = () => setMode(conn.state === 'connected' ? 'live' : 'polling');
      conn.bind('state_change', sync);
      sync();
      leave = () => echo.leave(name);
    });

    return () => {
      cancelled = true;
      leave?.();
    };
  }, [channel, event]);

  // Poll whenever the socket isn't connected (and once on mount).
  useEffect(() => {
    if (!channel) return;
    poller.current();
    if (mode === 'live') return;
    const id = window.setInterval(() => document.visibilityState === 'visible' && poller.current(), pollMs);
    return () => window.clearInterval(id);
  }, [channel, mode, pollMs]);

  return mode;
}

export { api };
