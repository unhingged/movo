/* Which lettering of a title is shown. movo makes names white by itself, and says with every title what came of it. */

/** white: there is a white one. colours: it keeps its own, whatever they are. null: movo doesn't say, so the app decides as it did before (ink() in colour.ts). */
export type Ink = 'white' | 'colours' | null;
type Title = { id: string; ink?: Ink };
/** What movo says of a title's lettering. The types don't know it yet, because no published movo says it. */
export const inkOf = (t: object | null | undefined): Ink => (t as { ink?: Ink } | null | undefined)?.ink ?? null;
/** Gets another lettering of this title ready. What it gives back puts it in the place of the one before. */
type Again = (id: string, ink: Ink) => Promise<() => void>;

/**
 * A title's lettering is chosen when it is seen for the first time, and stays so while anybody can look at it: no name turns from golden to white before somebody's eyes. one: what movo last said of a title. all:
 * of every title the app knows of.
 */
export function choices(one: (id: string) => Ink, all: () => Map<string, Ink>) {
  const chosen = new Map<string, Ink>(), makers = new Set<Again>(), ears = new Set<() => void>();
  let version = 0, busy = false;
  return {
    of(id: string): Ink {
      const was = chosen.get(id);
      if (was !== undefined) return was;
      const now = one(id);
      chosen.set(id, now);
      return now;
    },
    again(make: Again) { makers.add(make); },
    /** Nobody sees the app now, so the names that movo has made white since then can take their places. hidden: still nobody. */
    async renew(hidden: () => boolean) {
      const open = [...chosen].filter(([, ink]) => !ink).map(([id]) => id);
      if (busy || !open.length) return;
      busy = true;
      try {
        const says = all();
        for (const id of open) {
          const now = says.get(id);
          if (!now) continue;
          const puts = await Promise.all([...makers].map((make) => make(id, now))).catch(() => null);
          if (!hidden()) return;
          // What doesn't come stays as it is, and is tried the next time
          if (!puts) continue;
          chosen.set(id, now);
          for (const put of puts) put();
          version++;
          for (const ear of ears) ear();
        }
      } finally { busy = false; }
    },
    version: () => version,
    listen(ear: () => void) { ears.add(ear); return () => { ears.delete(ear); }; },
  };
}

const LONGEST = 1500;
/**
 * A name is only chosen once movo has said something of it. said: a card did. One of a row doesn't, and who comes from a link has none at all, so there the title itself is asked. A movo that doesn't answer
 * keeps nobody waiting for the name.
 */
export const heard = (said: boolean, ask: () => Promise<unknown>, most = LONGEST): Promise<void> => (said ? Promise.resolve() : Promise.race([ask().then(() => {}, () => {}), new Promise<void>((done) => { setTimeout(done, most); })]));

/** What movo says of the titles in these answers, however deep they lie in them. The first one that says something counts. */
export function inksIn(answers: unknown[]): Map<string, Ink> {
  const found = new Map<string, Ink>();
  const look = (x: unknown, deep: number) => {
    if (!x || typeof x !== 'object' || deep > 5) return;
    if ('hasLettering' in x && 'id' in x) { const { id, ink } = x as Title; if (ink && !found.has(id)) found.set(id, ink); return; }
    for (const v of Object.values(x)) look(v, deep + 1);
  };
  for (const a of answers) look(a, 0);
  return found;
}
