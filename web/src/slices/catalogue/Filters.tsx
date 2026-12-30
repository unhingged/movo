import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { DiscoverFilters } from '../../api/types';
import { Button, Icon, many, Seg, Sheet } from '../../kit';
import { useFilters, useFind, type Narrow } from './api';
import { Pick } from './pieces';

export const NONE: Narrow = { kind: '', genre: '', year: '', rating: '', language: '', service: '' };
const YEARS = Array.from({ length: new Date().getFullYear() - 1919 }, (_, i) => String(new Date().getFullYear() + 1 - i));

/** Next to the name of a genre on the page Search. The server also narrows by language and by streaming service. */
export function Filters({ by, kinds, set }: { by: Narrow; kinds: boolean; set: (change: Partial<Narrow>) => void }) {
  const pick = (k: keyof Narrow) => ({ value: by[k], onChange: (v: string) => set({ [k]: v }) });
  return (
    <div className="me-narrow" role="group" aria-label="Filters">
      {kinds && <Seg label="Kind" items={[['', 'All'], ['movie', 'Movies'], ['series', 'Series']]} {...pick('kind')} />}
      <Pick label="Year" items={[['', 'Any year'], ...YEARS.map((y): [string, string] => [y, y])]} {...pick('year')} />
      <Pick label="Rating" items={[['', 'Any rating'], ['6', '6 or better'], ['7', '7 or better'], ['8', '8 or better']]} {...pick('rating')} />
    </div>
  );
}

// ---------- On Discover ----------

const THIS = new Date().getFullYear(), KINDS: [string, string][] = [['movie', 'Movies'], ['series', 'Series']], RATINGS = ['6', '7', '8'].map((n): [string, string] => [n, `${n} or better`]);
/** This year and the one before, and then ten years at a time. Nobody looks for exactly 1994. */
const TIMES: [string, string][] = [[String(THIS), String(THIS)], [String(THIS - 1), String(THIS - 1)], ...Array.from({ length: Math.floor(THIS / 10) - 197 }, (_, i): [string, string] => { const d = `${Math.floor(THIS / 10) * 10 - i * 10}s`; return [d, d]; }), ['older', 'Before 1980']];

/** What the address says. A word movo doesn't know there counts as nothing. */
export function read(params: URLSearchParams): Narrow {
  const get = (k: keyof Narrow, fits: (v: string) => boolean = () => true) => { const v = params.get(k) ?? ''; return fits(v) ? v : ''; };
  return { kind: get('kind', (v) => KINDS.some(([k]) => k === v)), genre: get('genre'), year: get('year', (v) => /^(\d{4}s?|older)$/.test(v)), rating: get('rating', (v) => Number(v) > 0 && Number(v) <= 10), language: get('language'), service: get('service') };
}

/** The best rated of a genre. With anything else that would hide what few people rated, so then the most popular come first. */
export const bestFirst = (by: Narrow) => !!(by.genre || by.rating) && !by.year && !by.language && !by.service;

/** What somebody chose, as words to show and to take away again. */
function chosen(by: Narrow, all?: DiscoverFilters): [keyof Narrow, string][] {
  const name = (l: { id: string; name: string }[] | undefined, id: string) => l?.find((x) => x.id === id)?.name ?? id;
  const words: [keyof Narrow, string][] = [['genre', by.genre], ['kind', KINDS.find(([k]) => k === by.kind)?.[1] ?? ''], ['year', by.year === 'older' ? 'Before 1980' : by.year], ['rating', by.rating && `${by.rating} or better`], ['language', by.language && name(all?.languages, by.language)], ['service', by.service && `On ${name(all?.services, by.service)}`]];
  return words.filter(([, t]) => t);
}

type Set = (change: Partial<Narrow>) => void;

/** One button next to the genres. It counts what is chosen besides the genre. */
export function MoreFilters({ by, set }: { by: Narrow; set: Set }) {
  const [open, setOpen] = useState(false), n = chosen({ ...by, genre: '' }).length;
  return (
    <>
      <button type="button" className="me-pick me-filter" aria-label={n ? `Filters, ${n} chosen` : 'Filters'} aria-haspopup="dialog" onClick={() => setOpen(true)}><Icon name="filter" /><span>Filters</span>{n > 0 && <em>{n}</em>}</button>
      {open && <FilterSheet by={by} set={set} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Every press counts at once, and the page behind it shows what is left. */
function FilterSheet({ by, set, onClose }: { by: Narrow; set: Set; onClose: () => void }) {
  const all = useFilters().data, any = Object.values(by).some(Boolean), found = useFind(by, bestFirst(by), any), n = found.isPlaceholderData ? undefined : found.data?.pages[0]?.total, [more, setMore] = useState(false);
  const services = all?.services ?? [], few = more || services.length <= FEW + 1 ? services : services.filter((s, i) => i < FEW || s.id === by.service);
  const country = all?.region ? new Intl.DisplayNames(['en'], { type: 'region' }).of(all.region)?.replace(/^(?=United|Netherlands|Philippines|Bahamas|Maldives|Dominican Rep|Central Afr|Cayman)/, 'the ') : '';
  const opts = (k: keyof Narrow, label: string, items: [string, string][], rest?: ReactNode) => (
    <section className="me-by" data-k={`by-${k}`}>
      <h3>{label}</h3>
      <div className="me-opts" role="group" aria-label={label}>{[['', 'Any'] as [string, string], ...items].map(([v, t]) => <button key={v} type="button" className="me-opt" aria-pressed={v === by[k]} onClick={() => set({ [k]: v })}>{t}</button>)}{rest}</div>
    </section>
  );
  return (
    <Sheet title="Filters" size="near" cancel="Close" onClose={onClose} main={{ label: !any ? 'Done' : n === undefined ? 'Show titles' : n ? `Show ${many(n, 'title')}` : 'Nothing fits', disabled: any && n === 0, onClick: onClose }}>
      <div className="me-by-top"><Seg label="Movies or series" items={[['', 'All'], ...KINDS]} value={by.kind} onChange={(kind) => set({ kind })} /><Button plain label="Clear all filters" disabled={!any} onClick={() => set(NONE)}>Clear</Button></div>
      {opts('year', 'Year', TIMES)}
      {opts('rating', 'Rating', RATINGS)}
      <section className="me-by line"><h3>Language</h3><Pick label="The language it was made in" items={[['', 'Any'], ...(all?.languages ?? []).map((l): [string, string] => [l.id, l.name])]} value={by.language} onChange={(language) => set({ language })} /></section>
      {services.length > 0 && opts('service', 'Streaming on', few.map((s) => [s.id, s.name]), few.length < services.length && <button type="button" className="me-opt" onClick={() => setMore(true)}>More</button>)}
      {services.length > 0 && <p className="me-by-foot">What they have{country ? ` in ${country}` : ''}, from JustWatch.</p>}
    </Sheet>
  );
}

/** So many services show at first. Some countries have forty. */
const FEW = 11;

/** What is chosen stays on the page, and one press takes it away. The genre alone has its own field already. */
export function Chips({ by, set }: { by: Narrow; set: Set }) {
  const all = useFilters().data, l = chosen({ ...by, genre: '' }).length ? chosen(by, all) : [], at = useRef(-1), box = useRef<HTMLDivElement>(null);
  // The one that was pressed is gone, so the next one takes its place under the keyboard
  useLayoutEffect(() => {
    if (at.current < 0) return;
    const left = box.current?.querySelectorAll<HTMLElement>('.me-chip') ?? [];
    (left[Math.min(at.current, left.length - 1)] ?? document.querySelector<HTMLElement>('.me-filter'))?.focus({ preventScroll: true });
    at.current = -1;
  }, [l.length]);
  if (!l.length) return null;
  return (
    <div className="me-chips" role="group" aria-label="Chosen filters" ref={box}>
      {l.map(([k, t], i) => <button key={k} type="button" className="me-chip" data-k={`f-${k}`} aria-label={`Remove ${t}`} onClick={() => { at.current = i; set({ [k]: '' }); }}><span>{t}</span><Icon name="close" /></button>)}
      <Button plain onClick={() => { at.current = 0; set(NONE); }}>Clear all</Button>
    </div>
  );
}
