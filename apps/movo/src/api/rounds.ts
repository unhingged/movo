/* Asking everybody on the Wi-Fi whether they are movo. Only the rounds, without the device, so that they can be tested. look-around.ts gives them the device. */

export interface Round<X> {
  /** Whom to ask, in this order */
  hosts: string[];
  /** What the movo at this address says about itself, or null */
  ask: (host: string, signal: AbortSignal) => Promise<X | null>;
  /** Whether the app is in front, and who wants to hear when that changes */
  front: () => boolean;
  hear: (f: () => void) => () => void;
  /** Kept from one search to the next. through: the network was asked for real. From then on the phone remembers for a while who didn't answer, and a quick no says nothing about the phone */
  was: { through: boolean };
}
const AT_ONCE = 48, WAITS = { /** Nobody answers later than that */ late: 1800, quick: 200, /** So long after the first no the phone's question may still come */ question: 2500, /** Until an answer to it counts */ after: 500 };

/**
 * One round, and another one whenever the app was away in between and nobody was found yet: an iPhone lays its question about the local network over the app, and says no to
 * every address until somebody answers it. kept-off: it still says no when nothing lies over the app. Not tried on a real iPhone yet.
 */
export async function rounds<X>({ hosts, ask, front, hear, was }: Round<X>, found: (host: string, says: X) => void, signal: AbortSignal, waits = WAITS): Promise<'done' | 'kept-off'> {
  const seen = new Set<string>();
  const until = (is: () => boolean, most?: number) => new Promise<void>((go) => {
    const done = () => { off(); clearTimeout(t); signal.removeEventListener('abort', done); go(); }, look = () => { if (is() || signal.aborted) done(); }, off = hear(look), t = most === undefined ? undefined : setTimeout(done, most);
    signal.addEventListener('abort', done); look();
  });
  for (;;) {
    const stop = new AbortController(), end = () => stop.abort();
    let away = !front(), slow = 0, next = 0;
    const off = hear(() => { if (!front()) away = true; else if (away && !seen.size) end(); });
    signal.addEventListener('abort', end); if (signal.aborted) end();
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      while (next < hosts.length && !stop.signal.aborted) {
        const host = hosts[next++]!, one = new AbortController(), enough = () => one.abort(), late = setTimeout(enough, waits.late), began = Date.now();
        stop.signal.addEventListener('abort', enough);
        const says = await ask(host, one.signal);
        clearTimeout(late); stop.signal.removeEventListener('abort', enough);
        if (says === null) { if (Date.now() - began >= waits.quick) slow++; } else if (!signal.aborted && !seen.has(host)) { seen.add(host); found(host, says); }
      }
    }));
    // Nobody lives at most addresses, and asking there takes seconds. When nearly all say no at once, it is the phone that says it
    const real = slow >= hosts.length * 0.1, refused = !real && !was.through && !seen.size;
    if (refused && !away) await until(() => away, waits.question);
    if (real && !away) was.through = true;
    if (away && !seen.size) { await until(front); await until(() => false, waits.after); }
    off(); signal.removeEventListener('abort', end);
    if (signal.aborted || seen.size) return 'done';
    if (!away) return refused ? 'kept-off' : 'done';
  }
}
