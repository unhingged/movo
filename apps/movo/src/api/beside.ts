/* After a short sleep an old connection can stay silent instead of failing. With https all questions share one, an iPhone takes about six seconds until it gives up on it, and asking again the same way waits just
   as long. But an iPhone, an iPad and an Apple TV have two ways: fetch comes from Expo, XMLHttpRequest from React Native, and each has connections of its own.
   So the short question, on which it depends whether movo is there, goes out over the other way too when it has no answer after two seconds. Is there an answer at once, and fetch still says nothing, then it isn't
   movo that is slow: the connection is dead. From then on everything goes over the other way, also what was being read, until fetch answers again. What was sent to change something is never sent twice. */

export interface Said { status: number; ok: boolean; headers: Headers; text: string }
/** ALONE: so long fetch has for itself. QUICK: a movo that is slow takes longer. GRACE: both may have waited for the same thing, then they are answered together. RESTS: it didn't help, so it isn't tried again for so long */
export const WAIT = { ALONE: 2000, QUICK: 1000, GRACE: 300, RESTS: 60_000 };
export interface Way {
  base: string;
  /** short: who is here. reads: may be asked twice. writes: may not */
  what: 'short' | 'reads' | 'writes';
  first: () => Promise<Said>;
  other: () => Promise<Said>;
  /** Ends whichever is still on its way */
  stop: () => void;
  /** Something that costs movo nothing, over fetch. It is answered once fetch works again */
  probe: () => Promise<unknown>;
}
/** The address where what fetch has open says nothing */
let dead = '', rests = 0, turn = 0;
const waits = new Set<{ base: string; go: () => void }>();

/** The device was asleep, or the network is another one: the other way's connections may be the old ones now. */
export function forgetWays() { dead = ''; rests = 0; turn++; }
/** Nobody has to know this but a test. */
export const isDead = () => dead;

function dies({ base, probe }: Way) {
  if (dead === base) return;
  dead = base;
  const mine = ++turn, over = () => { if (mine === turn) dead = ''; };
  probe().then(over, over);
  for (const w of [...waits]) if (w.base === base) w.go();
}

/** One question over the way that works. */
export function over(way: Way): Promise<Said> {
  const { base, what, first, other, stop } = way;
  // Nothing has gone out yet, so nothing goes twice
  if (dead === base) return other();
  if (what === 'writes') return first();
  return new Promise<Said>((done, no) => {
    let open = 1, why: unknown, heard = false, asked = false;
    const ends = () => { clearTimeout(late); waits.delete(me); }, fails = () => { if (!--open) { ends(); no(why); } }, wins = (said: Said) => { ends(); done(said); };
    const beside = (then: (quick: boolean | null) => void) => {
      if (asked) return;
      asked = true; open++;
      const since = Date.now();
      other().then((said) => { wins(said); then(Date.now() - since <= WAIT.QUICK); }, () => { fails(); then(null); });
    };
    // Found out by another question. The first one isn't needed any more, once there is an answer
    const me = { base, go: () => { waits.delete(me); clearTimeout(late); beside((quick) => { if (quick !== null) stop(); }); } };
    const late = what === 'short' ? setTimeout(() => {
      if (Date.now() < rests) return;
      beside((quick) => {
        if (!quick) { rests = Date.now() + WAIT.RESTS; if (quick === false) stop(); return; }
        setTimeout(() => { if (!heard) dies(way); stop(); }, WAIT.GRACE);
      });
    }, WAIT.ALONE) : undefined;
    waits.add(me);
    first().then((said) => { heard = true; wins(said); if (asked) stop(); }, (e: unknown) => { heard = true; why = e; fails(); });
  });
}

/** One question over the other way. An answer that came from another address than the one that was asked doesn't count: that one got no sign-in from the device either. */
export const otherWay = (method: string, url: string, headers: Record<string, string>, body: string | undefined, signal: AbortSignal) => new Promise<Said>((go, no) => {
  const x = new XMLHttpRequest(), end = () => x.abort(), from = (u: string) => /^https?:\/\/[^/?#]+/i.exec(u)?.[0].toLowerCase(), fails = (say: string) => { signal.removeEventListener('abort', end); no(new Error(say)); };
  x.open(method, url);
  // No cookie, as with fetch: the sign-in lies in the device's safe
  x.withCredentials = false;
  for (const [name, value] of Object.entries(headers)) x.setRequestHeader(name, value);
  x.onload = () => {
    if (x.responseURL && from(x.responseURL) !== from(url)) { fails('It came from another address.'); return; }
    signal.removeEventListener('abort', end);
    const all = new Headers();
    for (const line of (x.getAllResponseHeaders() ?? '').split(/\r?\n/)) { const at = line.indexOf(':'); if (at > 0) all.append(line.slice(0, at).trim(), line.slice(at + 1).trim()); }
    go({ status: x.status, ok: x.status >= 200 && x.status < 300, headers: all, text: x.responseText });
  };
  x.onerror = x.ontimeout = x.onabort = () => fails('No answer over the other way.');
  if (signal.aborted) { fails('No answer over the other way.'); return; }
  signal.addEventListener('abort', end);
  x.send(body);
});
