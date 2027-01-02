import { createContext, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { makeMutable, type SharedValue } from 'react-native-reanimated';
import type { RoomState } from './keep';
import type { Rect } from './large';

/** What a row or a grid has to know, so that its titles can be gone through as large cards and it stands at the right one afterwards. In points of the screen. */
export interface Line {
  /** Where the cover of this one is, also when it isn't on the screen */
  rect: (i: number) => Rect | null;
  /** Whether these two stand beside each other. In a grid the next one can be in the next line */
  beside?: (i: number, k: number) => boolean;
  /** The covers around this one become cards */
  opens?: (i: number) => void;
  /** The row moves there, at once: nobody sees it. Then what can be chosen there is handed over, or nothing if it isn't there */
  bring: (i: number, room: RoomState | null, then: (view: unknown) => void) => void;
}
/** The titles of one row or one grid, in their order. */
export class Among {
  ids: string[] = [];
  /** The covers go while the cards grow out of them, and only they */
  readonly seen: SharedValue<number> = makeMutable(1);
  /** How many there are, when only the first of them are known yet, and how more of them come */
  total?: number;
  more?: () => void;
  /** They aren't covers but cut out of the wide pictures: how round they are, and how much longer the chosen one is, in points of the screen. words: what stands on one, so many points wide. It goes and comes back with the card */
  cut?: { round: number; more: number; wide: number; words: (id: string) => ReactNode };
  /** Covers that don't grow like every other picture: how large the chosen one is and how much longer, in points of the drawing, and the line that stands in what is added (Long.tsx) */
  readonly own = new Map<string, { grow: number; more: number; line?: () => string }>();
  private views = new Map<string, unknown>();
  private waits: { id: string; does: (view: unknown) => void } | null = null;
  constructor(readonly line: Line) {}
  put(id: string, view: unknown) { if (view) { this.views.set(id, view); if (this.waits?.id === id) { const w = this.waits; this.waits = null; w.does(view); } } }
  drop(id: string, view: unknown) { if (this.views.get(id) === view) this.views.delete(id); }
  at = (id: string) => this.views.get(id);
  /** What can be chosen for this title. A long row draws it only when it stands there, so it may come a moment later, but never without an answer. */
  view(id: string, then: (view: unknown) => void) {
    const v = this.views.get(id);
    if (v) { then(v); return; }
    const w = { id, does: (x: unknown) => { clearTimeout(late); then(x); } }, late = setTimeout(() => { if (this.waits === w) { this.waits = null; then(null); } }, 400);
    this.waits = w;
  }
}
export const InAmong = createContext<Among | null>(null);

/** One title that was opened from a row, and lies over the page it came from. */
export interface Opened { key: number; id: string; ids: string[]; at: number; among: Among; /** The page it came from */ room: RoomState | null; /** Which title is in front by now, and whether it is open to its whole page already, and how it opens. The player asks for that (play/series.ts) */ shows?: () => { id: string; wide: boolean; widen: () => void } }
/** What lies over one page of the Stack: the titles that were opened from it, each over the one before. */
export class Host {
  all: Opened[] = [];
  /** The page under them. It goes once a title fills the screen, so that it doesn't shine through while another page comes or goes */
  readonly under: SharedValue<number> = makeMutable(1);
  /** They go all together, because another page comes to the front for good */
  leaves = false;
  private ears = new Set<() => void>();
  hear = (f: () => void) => { this.ears.add(f); return () => void this.ears.delete(f); };
  private n = 0;
  private set(all: Opened[]) { this.all = all; this.ears.forEach((f) => f()); }
  open(o: Omit<Opened, 'key'>) { if (o.room) o.room.covered = true; this.set([...this.all, { ...o, key: ++this.n }]); }
  shut(key: number) { this.set(this.all.filter((x) => x.key !== key)); }
  top = () => this.all.at(-1);
  /** All of them, before another page comes to the front. They fade, and then they are gone (empty). */
  clear() { for (const o of this.all) { if (o.room) o.room.covered = false; o.among.seen.value = 1; } this.under.value = 1; this.leaves = true; this.set([...this.all]); }
  empty = () => { this.leaves = false; this.set([]); };
}
/** The hosts of all pages that are in the Stack. What lies over a page isn't drawn in it but beside the Stack: an Apple TV answers its Menu key itself for whatever is in a page of the Stack, so that Back would leave the page with everything over it. The sheets and the film lie outside for the same reason (Frame.tsx, play/now.ts). */
export interface Place { host: Host; navigation: unknown; route: unknown }
class Places {
  all: Place[] = [];
  private ears = new Set<() => void>();
  hear = (f: () => void) => { this.ears.add(f); return () => void this.ears.delete(f); };
  private set(all: Place[]) { this.all = all; this.ears.forEach((f) => f()); }
  put(p: Place) { this.set([...this.all.filter((x) => x.host !== p.host), p]); }
  drop(host: Host) { this.set(this.all.filter((x) => x.host !== host)); }
}
export const places = new Places();
export const InHost = createContext<Host | null>(null);

/** While OK is being answered: what was pressed, and where it stands. openPage (go.ts) looks here, so nothing between them has to pass it on. */
export const from: { now: { id: string; among: Among; host: Host; room: RoomState | null } | null } = { now: null };
/** Opens a title out of its row, if it stands in one. */
export function outOfRow(id: string): boolean {
  const f = from.now;
  // Not on an Android TV yet: nobody has looked at it there, and a page opens as before
  if (!f || f.id !== id || Platform.OS === 'android') return false;
  const at = f.among.ids.indexOf(id);
  // One press opens one, also when it is pressed twice before the first is there
  if (at < 0 || !f.among.line.rect(at) || f.room?.covered) return false;
  f.among.line.opens?.(at);
  f.host.open({ id, ids: f.among.ids, at, among: f.among, room: f.room });
  return true;
}
