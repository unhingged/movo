import { QueryClient, type DefaultedQueryObserverOptions, type Query, type QueryClientConfig, type QueryObserverOptions } from '@tanstack/react-query';
import { TIMES, WAITS } from './lost';

/* When a question that failed is asked again by itself. reach.ts has the breaks for a movo that doesn't answer at all. But something in front of it can also answer 502 for one question and let the others
   through, for example while movo starts. Every other answer then says that movo is there, so each question has breaks of its own here: the first time at once, then after 10, 20, 40 and 60 seconds.
   Whatever somebody presses goes out at once, as always.
   And a question is never sent again because something is drawn. A part of a page that appears once an answer is there, also when it was a no, and asks the same would put the question back to "not answered",
   go away with it, come again, and ask each time.
   While it is asked again, what it failed with stays. The library forgets it at that moment, so a page would go back to waiting at each break and then say the same once more.
   When movo is back, or the line to it, everything may be old: the page in front, the ones under it, the numbers on the tabs. Asking all of it at once would be some sixty questions for a movo that has only
   just recovered. So only what somebody sees is asked, the page first, and four at a time. The rest is old until somebody goes there (front.tsx says who is in front). */

/** After so many failures in a row. */
const rest = (n: number) => WAITS[Math.min(n, WAITS.length) - 1]!;
/** The page after the last one failed, and what was there before is still right. */
const further = (q: Query) => (q.state.fetchMeta as { fetchMore?: { direction?: string } } | null)?.fetchMore?.direction === 'forward';
/** So many questions at once when everything may be old */
const AT_ONCE = 4;
/** A page, or what stands around the pages, and whether it is in front. Its questions carry it (front.tsx). A question without one belongs to what lies over every page, such as a film in the small window, and that is always seen. */
export interface Spot { on: boolean; /** What is asked first. 0: a page, 2: what stands around it */ rank: number; /** A sheet: something of the page under it is still to be seen */ over?: boolean }
const OVER_ALL = 1, UNDER = 3;
/** again: all of it. next: only the page that failed. both: one after the other */
type Much = 'again' | 'next' | 'both';
interface Pages { hasNextPage?: boolean; fetchNextPage: (how?: { cancelRefetch?: boolean }) => Promise<unknown>; getCurrentResult: () => { hasNextPage?: boolean } }

export class Patient extends QueryClient {
  #failed = new WeakMap<Query, { n: number; /** The library's own count of failures, to know whether this one is in it already */ seen: number }>();
  /** They failed, and nobody has looked at them since. Whoever comes now opens the page anew */
  #alone = new WeakSet<Query>();
  /** What it failed with last */
  #why = new WeakMap<Query, Error>();
  /** When the question went out whose answer is there, or on its way */
  #began = new WeakMap<Query, number>();
  /** Old, and not asked again yet. What nobody sees stays in here until somebody comes */
  #old = new Map<Query, Much>();
  #out = 0;
  #ends: (() => void)[] = [];
  #front = new Set<Spot>();
  #before = new Set<Spot>();
  #timer: ReturnType<typeof setTimeout> | undefined;
  #away: () => boolean;
  #passes: (e: unknown) => boolean;
  /** away: movo doesn't answer at all right now, so nothing is asked before reach.ts says that it's back. passes: this failure goes away by itself. A no from movo doesn't, and isn't asked about again and again */
  constructor(config: QueryClientConfig, away: () => boolean, passes: (e: unknown) => boolean) {
    super(config);
    this.#away = away; this.#passes = passes;
    this.getQueryCache().subscribe((e) => {
      if (e.type === 'observerRemoved' && e.query.state.status === 'error' && !e.query.getObserversCount()) this.#alone.add(e.query);
      if (e.type === 'removed') this.#old.delete(e.query);
      if (e.type !== 'updated') return;
      if (e.action.type === 'fetch') { this.#began.set(e.query, Date.now()); this.#old.delete(e.query); }
      // Put there by hand, such as what movo answered to a change
      else if (e.action.type === 'success' && e.action.manual) this.#began.set(e.query, e.action.dataUpdatedAt ?? Date.now());
      if (e.action.type === 'fetch') this.#alone.delete(e.query);
      else if (e.action.type === 'error' && !e.query.getObserversCount()) this.#alone.add(e.query);
      const why = this.#why.get(e.query);
      if (e.action.type === 'fetch' && why && e.query.state.status === 'pending') e.query.setState({ error: why, status: 'error' });
      if (e.action.type === 'success') { this.#failed.delete(e.query); this.#why.delete(e.query); }
      else if (e.action.type === 'error') { this.#failed.set(e.query, { n: this.#count(e.query), seen: e.query.state.errorUpdateCount }); this.#why.set(e.query, e.action.error); }
    });
  }
  /** How often it failed in a row. The library says so a moment later than the question itself knows it. */
  #count(q: Query) { const no = this.#failed.get(q), { status, errorUpdateCount } = q.state; return status !== 'error' ? 0 : (no?.n ?? 0) + (no?.seen === errorUpdateCount ? 0 : 1); }
  /** Whether a part that is drawn now may ask. Not when somebody on the screen has the failed answer already, before its break is over. */
  #may = (q: Query) => q.state.status !== 'error' || this.#alone.has(q) || Date.now() >= q.state.errorUpdatedAt + rest(Math.max(1, this.#count(q)));
  /** What asks every few seconds by itself keeps the breaks too. */
  override defaultQueryOptions(options: any): any {
    if (options._defaulted) return super.defaultQueryOptions(options);
    const all = { retryOnMount: this.#may, refetchOnMount: this.#may, ...super.defaultQueryOptions(options) } as DefaultedQueryObserverOptions & Pick<QueryObserverOptions, 'refetchInterval'>, every = all.refetchInterval;
    if (!every) return all;
    return { ...all, refetchInterval: (q: Query) => { const ms = typeof every === 'function' ? every(q as never) : every, n = this.#count(q); return ms && n ? Math.max(ms, rest(n)) : ms; } };
  }
  /** movo answers again. all: it was away so long that everything may be old. Otherwise only what failed is asked again, each in its own time. */
  async back(all: boolean) {
    clearTimeout(this.#timer);
    if (!all) { this.#due(); return; }
    // Whoever heard the answer hasn't put it away yet, and asking the same now would throw it away
    await new Promise<void>((go) => { setTimeout(go); });
    const broken = this.#broken(), lists = new Set(broken.filter(further));
    broken.forEach((q) => this.#failed.delete(q));
    // Only the short question was answered since then. What is still on its way went out to a movo that wasn't there
    await this.anew(Date.now() - TIMES.EACH, { lists, renews: true });
  }
  /**
   * What was asked before `since` may be old. What somebody sees is asked now, and it ends when that is answered. Everything else when somebody goes there.
   * of: only these. renews: also what is on its way. lists: their next page failed, so they go on where they were.
   */
  anew(since = Date.now(), { of, renews, lists }: { of?: (q: Query) => boolean; renews?: boolean; lists?: Set<Query> } = {}): Promise<void> {
    for (const q of this.getQueryCache().getAll()) {
      const flies = q.state.fetchStatus !== 'idle';
      if ((of && !of(q)) || ((this.#began.get(q) ?? 0) > since && !(renews && flies)) || (flies && q.state.data === undefined)) continue;
      q.invalidate();
      if (q.isActive()) this.#old.set(q, lists?.has(q) ? 'both' : 'again');
    }
    return new Promise((done) => { this.#ends.push(done); this.#pump(); });
  }
  /** A page comes to the front, or goes from there. ends: it is gone for good. */
  turns(spot: Spot, on: boolean, ends = false) {
    spot.on = on;
    if (on) { this.#front.add(spot); this.#before.delete(spot); } else { this.#front.delete(spot); if (ends) this.#before.delete(spot); else this.#before.add(spot); }
    // The one that goes and the one that comes say so one after the other
    queueMicrotask(() => { if (this.#front.size && !this.#covered()) this.#before.clear(); this.#pump(); });
  }
  #covered() { for (const s of this.#front) if (s.over) return true; return false; }
  /** How soon it is asked. Infinity: nobody sees it. */
  #rank(q: Query) {
    const covered = this.#covered();
    return Math.min(Infinity, ...q.observers.map((o) => {
      const { enabled, spot } = o.options as { enabled?: boolean | ((q: Query) => boolean); spot?: Spot };
      if ((typeof enabled === 'function' ? enabled(q) : enabled) === false) return Infinity;
      return !spot ? OVER_ALL : spot.on ? spot.rank : covered && this.#before.has(spot) ? UNDER + spot.rank : Infinity;
    }));
  }
  /** Asks what is old and seen, and waits while movo doesn't answer. */
  #pump() {
    if (this.#away()) return;
    while (this.#out < AT_ONCE) {
      let first: Query | null = null, best = Infinity;
      for (const q of this.#old.keys()) { const r = this.#rank(q); if (r < best) { best = r; first = q; } }
      if (!first) break;
      const much = this.#old.get(first)!;
      this.#old.delete(first); this.#out++;
      void this.#send(first, much).catch(() => {}).finally(() => { this.#out--; this.#pump(); });
    }
    if (!this.#out) this.#ends.splice(0).forEach((f) => f());
  }
  async #send(q: Query, much: Much) {
    if (much === 'next') { const next = this.#next(q); if (next) { await next; return; } }
    await this.refetchQueries({ predicate: (x) => x === q, type: 'active' });
    if (much === 'both' && q.state.status === 'success') await this.#next(q);
  }
  #broken() { return this.getQueryCache().findAll({ predicate: (q) => q.state.status === 'error' }); }
  #next(q: Query) {
    const list = q.observers.find((o) => 'fetchNextPage' in o) as unknown as Pages | undefined;
    return list?.getCurrentResult().hasNextPage ? list.fetchNextPage({ cancelRefetch: false }) : null;
  }
  #due() {
    clearTimeout(this.#timer);
    if (this.#away()) { this.#timer = setTimeout(() => this.#due(), TIMES.EACH); return; }
    const now = Date.now();
    let soon = Infinity;
    for (const q of this.#broken()) {
      // It is on its way, or nobody looks at it: then it is asked when somebody comes
      if (q.state.fetchStatus !== 'idle' || this.#old.has(q)) continue;
      if (!q.isActive()) { q.invalidate(); continue; }
      const n = this.#count(q), at = n < 2 ? now : q.state.errorUpdatedAt + rest(n - 1);
      if (at > now) { if (this.#passes(q.state.error)) soon = Math.min(soon, at); } else this.#old.set(q, further(q) ? 'next' : 'again');
    }
    this.#pump();
    if (soon < Infinity) this.#timer = setTimeout(() => this.#due(), soon - now);
  }
}
