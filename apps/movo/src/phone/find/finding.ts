/* A copy of web/src/slices/catalogue/finding.ts: what a search shows at once, and what movo's answer makes of it. Change both. */
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { KnownTitle, MakerView, SearchView, TitleCard, TitleWith } from '@/api/types';
import { useKnown, useLook } from '@/api/titles';
import { FAIR, fits, fold, GOOD, MAYBE, name, read, type Name } from './near';
import { here } from './words';

export type Where = '' | 'movie' | 'series' | 'people' | 'library';

/** What is on the page for these words. Asking: the movie database hasn't answered yet, so there may be more. */
export interface Shown {
  titles: TitleCard[];
  people: MakerView[];
  with: TitleWith[];
  near: TitleCard[];
  /** What came by scrolling. It stands below everything else, so nothing above it moves. */
  more: TitleCard[];
  exactly?: string | null;
  instead?: string | null;
  meant?: string | null;
  called?: string | null;
  season?: number | null;
  /** The movie database has more than what is here. */
  further?: boolean;
  link: boolean;
  asking: boolean;
  /** Only the numbers that are true. */
  count: Partial<Record<Where, number>>;
  old?: string | null;
}

interface Entry { title: TitleCard; votes: number; names: Name[] }

const once = <T extends { id: string | number }>(all: T[]) => [...new Map(all.map((x) => [x.id, x])).values()];
const names = new Map<string, Name>();
const named = (text: string) => names.get(text) ?? names.set(text, name(text)).get(text)!;

/** The titles movo has heard of, and whatever a search has brought since. */
function useHeard() {
  const known = useKnown().data, cache = useQueryClient();
  return (): Entry[] => {
    const all = new Map<string, Entry>((known ?? []).map((k: KnownTitle) => [k.title.id, { title: k.title, votes: k.votes, names: [k.title.name, ...k.names].map(named) }]));
    for (const [, d] of cache.getQueriesData<InfiniteData<SearchView> | SearchView>({ queryKey: ['titles', 'search'] }))
      for (const v of d ? ('pages' in d && Array.isArray(d.pages) ? (d as InfiniteData<SearchView>).pages : [d as SearchView]) : [])
        for (const t of v.titles) { const k = all.get(t.id); all.set(t.id, { title: t, votes: k?.votes ?? 0, names: k?.names ?? [named(t.name)] }); }
    return [...all.values()];
  };
}

/** What movo can find without asking anybody, best first: what fits, or when nothing does, what was meant. */
function atOnce(q: string, where: Where, exact: boolean, heard: Entry[]) {
  const typed = read(q);
  if (typed.link || where === 'people' || !fold(q)) return { titles: [] as TitleCard[] };
  const all = heard.filter(({ title: t }) => (where === 'library' ? here(t) : !where || t.kind === where)).map((e) => ({ ...e, fit: fits(typed, e.names, e.title.year) })).filter((e) => e.fit.like >= FAIR);
  const right = all.filter((e) => !e.fit.slip), rank = (e: (typeof all)[number]) => e.fit.like + 0.025 * Math.log10(e.votes + 1) + (here(e.title) ? 0.03 : 0);
  // Only the library is known as a whole. Everywhere else somebody may know a better one
  const least = where === 'library' && !all.some((e) => e.fit.like >= GOOD) ? MAYBE : GOOD, some = (right.length || exact ? right : all.filter((e) => e.fit.like >= least)).sort((a, b) => rank(b) - rank(a)).slice(0, 20), top = some[0];
  return { titles: some.map((e) => e.title), instead: top && !right.length ? top.fit.name : null, called: top && right.length && top.fit.name !== top.title.name ? top.fit.name : null };
}

/** Text is what stands in the field right now, q what it was when somebody last paused. */
export function useFinding(text: string, q: string, where: Where, exact: boolean) {
  const heard = useHeard(), known = useKnown().data, look = useLook(q, where, exact), all = useLook(q, '', exact, where !== '').data?.pages, next = look.hasNextPage;
  // With every letter, and never again for the same letters: what is shown keeps its order when the answer comes
  const first = useMemo(() => atOnce(text, where, exact, heard()), [text, where, exact, known]);
  const pages = text.trim() === q ? look.data?.pages : undefined, shown = useMemo<Shown>(() => {
    const p = pages?.[0], link = read(text || ' ').link, base = { with: [], near: [], more: [], people: [], link, count: {} };
    if (!p) return { ...base, ...first, asking: true };
    const by = new Map(p.titles.map((t) => [t.id, t])), best = p.titles[0], kept = first.titles.filter((t) => t.id !== best?.id && by.has(t.id)).map((t) => by.get(t.id)!), had = new Set([best?.id, ...kept.map((t) => t.id)]);
    const titles = best ? [best, ...kept, ...p.titles.filter((t) => !had.has(t.id))] : [], every = new Set(titles.map((t) => t.id)), more: TitleCard[] = [];
    for (const t of pages!.slice(1).flatMap((x) => x.titles)) if (!every.has(t.id)) { every.add(t.id); more.push(t); }
    // True only when every page is here
    const whole = where ? all : pages, last = whole?.at(-1), found = once(whole?.flatMap((x) => x.titles) ?? []), kind = (k: string) => found.filter((t) => t.kind === k).length;
    return {
      ...base, titles, more, people: once(pages!.flatMap((x) => x.people)), further: next, with: p.with, near: p.near, exactly: p.exactly, instead: p.instead, meant: p.meant, called: p.called, season: p.season, old: p.oldSince, asking: false,
      count: { library: p.here, ...(last && last.page >= last.pages ? { movie: kind('movie'), series: kind('series'), people: once(whole!.flatMap((x) => x.people)).length } : {}) },
    };
  }, [first, pages, all, where, next]);
  return { shown, look };
}
