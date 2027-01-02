import { useEffect, useRef, useState } from 'react';
import { ApiProblem } from '@/api/client';
import { askForCode, codeAnswered } from '@/api/door';
import type { PairStart } from '@/api/types';

const TEN = 600_000, wait = (ms: number) => new Promise((f) => setTimeout(f, ms));
/** movo didn't answer at all. Everything else it said itself. */
export const silent = (e: unknown) => !(e instanceof ApiProblem) || e.code === 'offline';
/** A TV's clock can be wrong by days. Then ten minutes count from when the code came, and movo has the last word anyway. */
export const lasts = (until: string, came: number) => { const left = Date.parse(until) - came; return left > 0 && left <= TEN ? left : TEN; };

type Person = Exclude<Awaited<ReturnType<typeof codeAnswered>>, 'late' | null>;

/**
 * A code for this TV, and the phone's yes to it. It isn't kept with the other answers of movo: the yes signs somebody in, that throws all of those away, and the room would ask for a new code instead of saying hello.
 */
export function useCode(base: string | null, yes: (p: Person) => void) {
  const [code, setCode] = useState<(PairStart & { ends: number }) | null>(null), [error, setError] = useState<unknown>(null), [late, setLate] = useState(false), [now, tick] = useState(Date.now), [n, again] = useState(0), told = useRef(yes);
  told.current = yes;
  useEffect(() => {
    if (!base) return;
    let on = true;
    void (async () => {
      try {
        const c = await askForCode().catch(async (e: unknown) => { if (!silent(e)) throw e; await wait(1200); return askForCode(); });
        if (on) { const came = Date.now(); tick(came); setLate(false); setError(null); setCode({ ...c, ends: came + lasts(c.until, came) }); }
      } catch (e) { if (on) setError(e); }
    })();
    return () => { on = false; };
  }, [base, n]);
  useEffect(() => {
    if (!code) return;
    let on = true;
    const count = setInterval(() => tick(Date.now()), 5000), end = setTimeout(() => setLate(true), code.ends - Date.now());
    void (async () => {
      while (on) {
        await wait(2000);
        if (!on) return;
        // A question that gets no answer is asked again
        const a = await codeAnswered(code.ticket).catch(() => null);
        if (a === 'late') { if (on) setLate(true); return; }
        // Whoever was let in is signed in by now, wherever this room is
        if (a) { told.current(a); return; }
      }
    })();
    return () => { on = false; clearInterval(count); clearTimeout(end); };
  }, [code]);
  return { code, error, late, minutes: code ? Math.min(10, Math.max(1, Math.ceil((code.ends - now) / 60_000))) : 0, again: () => { setError(null); again((x) => x + 1); } };
}
