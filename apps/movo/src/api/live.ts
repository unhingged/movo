import { HubConnectionBuilder, HttpTransportType, LogLevel } from '@microsoft/signalr';
import { focusManager } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { knock, mayCarry, papers, queries } from './client';
import { about } from './lists';
import { TIMES } from './lost';
import { wayNow } from './reach';
import { token, useSession } from './session';

/** The server says by itself what changed in the last minute, as soon as the line is there. Nobody knows what it would have said before that */
const KEPT = 50_000;
const wait = (tries: number) => Math.min(30_000, 1000 * 2 ** tries);
type Hear = (topics: string[]) => void;
const ears = new Set<Hear>();
/** For what isn't a query. The player listens for "play". */
export const onLive = (f: Hear) => { ears.add(f); return () => void ears.delete(f); };

/** One connection for the whole app, as in the web app: the server names the topics that changed, and every query whose key starts with one is asked again. It rests while the app is in the background. */
export function useLive() {
  const { base, now, moving } = useSession();
  useEffect(() => {
    const mine = token(); // of this home. Looked up anew at every try, it could be the one of the next home
    if (!base || !now || !mine || moving) return;
    const t0 = performance.now(), { Authorization: _, ...rest } = papers();
    const hub = new HubConnectionBuilder()
      // Only a WebSocket carries the sign-in as a header. The other ways would put it into the address
      .withUrl(`${base}/live`, { headers: rest, accessTokenFactory: async () => { await mayCarry(); return mine; }, transport: HttpTransportType.WebSockets, /* It would only ask which ways there are, over a connection that may be dead */ skipNegotiation: true })
      .withAutomaticReconnect({ nextRetryDelayInMilliseconds: (c) => wait(c.previousRetryCount) })
      .configureLogging(LogLevel.None)
      .build();
    const tell: Hear = (topics) => { topics.forEach((topic) => /* What lies under a film waits until the film is over (breaks.ts) */ void (topic === 'lists' ? queries.anew(Date.now(), { of: (q) => about(topic, q.queryKey) }) : queries.invalidateQueries({ queryKey: [topic] }))); ears.forEach((f) => f(topics)); };
    hub.on('changed', tell);
    hub.on('lately', (topics: Record<string, number>) => {
      const now = Date.now(), all = Object.entries(topics).filter(([, ago]) => ago <= performance.now() - t0);
      all.forEach(([topic, ago]) => void queries.anew(now - ago, { of: (q) => about(topic, q.queryKey) }));
      ears.forEach((f) => f(all.map(([topic]) => topic)));
    });
    // The line dropped. Mostly it is back at once, and nobody hears about it. Is movo gone, somebody knows it a few seconds later and not when they press something
    hub.onreconnecting(() => { left ??= Date.now(); if (!wayNow().lost) void knock(); });
    hub.onreconnected(() => back());

    /** Since when nobody says what changed. What was asked after that is as it should be */
    let left: number | null = Date.now();
    const back = () => { const since = Math.max(left ?? 0, Date.now() - KEPT); left = null; void queries.anew(since); };
    let stopped = false, timer: ReturnType<typeof setTimeout> | undefined;
    const start = async (tries = 0) => {
      clearTimeout(timer);
      if (stopped || hub.state !== 'Disconnected') return;
      try { await hub.start(); if (tries) back(); else left = null; } catch { if (!stopped) timer = setTimeout(() => void start(tries + 1), wait(tries)); }
    };
    void start();
    const seen = AppState.addEventListener('change', (s) => {
      focusManager.setFocused(s === 'active');
      if (s === 'active') { /* reach.ts has just asked who is here */ void queries.anew(Date.now() - TIMES.SAY, { of: (q) => q.isStale() }); void start(1); } else if (s === 'background') { left ??= Date.now(); clearTimeout(timer); void hub.stop(); }
    });
    return () => { stopped = true; clearTimeout(timer); seen.remove(); void hub.stop(); };
  }, [base, now, moving]);
}
