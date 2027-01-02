/* A list that gets longer or shorter: which lines stay, which close and which open. */
export interface Kept<X> { key: string; it: X; /** It is in the list. Otherwise it closes, and goes after that */ open: boolean; /** It wasn't there before, so it opens. fades: everything is another one, so it only fades in at its place */ comes: '' | 'opens' | 'fades' }

/** More lines than these don't move at once: then it is another list, and not the same one with something changed. */
const MOST = 4;
/** What stands there now becomes what is in the list. Lines that close keep their place between the others until they are gone. */
export function follow<X>(was: Kept<X>[], now: { key: string; it: X }[]): Kept<X>[] {
  const had = new Map(was.filter((x) => x.open).map((x) => [x.key, x])), has = new Set(now.map((x) => x.key)), left = was.filter((x) => !has.has(x.key)), fresh = now.filter((x) => !had.has(x.key)), stay = now.length - fresh.length;
  if (had.size && now.length && (!stay || left.filter((x) => x.open).length + fresh.length > MOST)) return now.map((x) => ({ ...x, open: true, comes: had.has(x.key) ? had.get(x.key)!.comes : 'fades' }));
  const all: Kept<X>[] = now.map((x) => ({ ...x, open: true, comes: had.get(x.key)?.comes ?? 'opens' }));
  // One that closes stays behind the one it stood behind
  for (const x of left) {
    const before = was.slice(0, was.indexOf(x)).reverse().find((y) => all.some((z) => z.key === y.key)), at = before ? all.findIndex((z) => z.key === before.key) + 1 : 0;
    all.splice(at, 0, { ...x, open: false });
  }
  return all;
}
/** It has closed. */
export const without = <X,>(all: Kept<X>[], key: string) => all.filter((x) => x.open || x.key !== key);
