/**
 * Live ticket updates over Neon Realtime.
 *
 * The server (POST /api/realtime/tickets) seals a live query that returns only a
 * fingerprint of the tickets collection. Whenever it changes we call
 * `onTicketsChanged`, which re-fetches GET /api/tickets (role-filtered).
 *
 * Sealed queries expire after ~60s and are renewed 10s early. While the app is
 * paused (tab hidden or user idle) renewals stop, so an idle tab sends nothing;
 * `resume()` renews right away and the subscription catches up.
 */

import type {
  LiveQuerySnapshot,
  MaterializedLiveQuerySubscription,
  RealtimeClient,
  SealedLiveQuery,
} from '@neon/realtime/client';

interface TicketsVersionRow {
  key: string;
  version: string;
}

export interface SealedTickets {
  url: string;
  sealed: SealedLiveQuery<TicketsVersionRow>;
}

export interface LiveTickets {
  /** True while changes are streaming, so polling can be skipped. */
  isLive(): boolean;
  pause(): void;
  resume(): void;
  stop(): void;
}

const RENEW_EARLY_MS = 10_000;
const RETRY_MS = 5_000;

export function startLiveTickets(
  fetchSealed: () => Promise<SealedTickets>,
  onTicketsChanged: () => void
): LiveTickets {
  let client: RealtimeClient | null = null;
  let sub: MaterializedLiveQuerySubscription<TicketsVersionRow> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let expiresAt = 0;
  let status: LiveQuerySnapshot<TicketsVersionRow>['status'] | 'off' = 'off';
  let lastVersion: string | undefined;
  let paused = false;
  let stopped = false;
  let starting = false;

  const teardown = () => {
    clearTimeout(timer);
    sub?.unsubscribe();
    client?.close();
    sub = null;
    client = null;
    status = 'off';
  };

  const scheduleRenewal = () => {
    clearTimeout(timer);
    if (stopped || paused) return;
    timer = setTimeout(renew, Math.max(0, expiresAt - Date.now() - RENEW_EARLY_MS));
  };

  async function renew() {
    if (stopped || paused || !sub) return;
    try {
      const next = await fetchSealed();
      if (stopped || !sub) return;
      expiresAt = next.sealed.expiresAt;
      await sub.renew(next.sealed);
      scheduleRenewal();
    } catch {
      if (status === 'error') {
        // An error is final for this subscription: start a fresh one.
        teardown();
        void start();
      } else if (!stopped) {
        clearTimeout(timer);
        timer = setTimeout(renew, RETRY_MS);
      }
    }
  }

  async function start() {
    if (stopped || starting || sub) return;
    starting = true;
    try {
      const first = await fetchSealed();
      if (stopped) return;
      const { createRealtimeClient } = await import('@neon/realtime/client');
      client = createRealtimeClient({ url: first.url });
      sub = client.subscribe(first.sealed);
      expiresAt = first.sealed.expiresAt;
      sub.onChange((snap) => {
        status = snap.status;
        if (snap.status !== 'live') return;
        const version = snap.data?.[0]?.version ?? '';
        if (lastVersion !== undefined && version !== lastVersion) onTicketsChanged();
        lastVersion = version;
      });
      scheduleRenewal();
    } catch {
      // Realtime unavailable (not configured, network, origin not allowed):
      // isLive() stays false and the caller keeps polling.
      teardown();
    } finally {
      starting = false;
    }
  }

  void start();

  return {
    isLive: () => status === 'live',
    pause() {
      paused = true;
      clearTimeout(timer);
    },
    resume() {
      if (!paused) return;
      paused = false;
      if (!sub) void start();
      else void renew();
    },
    stop() {
      stopped = true;
      teardown();
    },
  };
}
