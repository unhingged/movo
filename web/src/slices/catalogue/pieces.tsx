import { useRef, type ComponentProps, type ReactNode, type RefObject } from 'react';
import { ApiProblem } from '../../api/client';
import { runs, usePerson } from '../../api/me';
import type { Standing, TitleCard, TitleKind } from '../../api/types';
import { Button, Empty, Go, Icon, list, Load, many, Poster, say, Tag, type Said } from '../../kit';
import { calm } from '../../theme';

// ---------- Words ----------

/** "1 to 4", "1 and 3" */
export const span = (n: number[]) => (n.length > 2 && n.every((x, i) => !i || x === n[i - 1]! + 1) ? `${n[0]} to ${n.at(-1)}` : list(n.map(String)));
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "season 1", "seasons 1 to 4" */
export const seasons = (n: number[]) => `season${n.length > 1 ? 's' : ''} ${span(n)}`;
export const res = (p: number | null | undefined) => (p === 2160 ? '4K' : p ? `${p}p` : '');
export const length = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`);
/** Something of it can be watched now. */
export const here = (t: TitleCard) => t.standing.seasonsHere > 0 || t.standing.kind === 'here';
/** Whether a number on one of these cards moves without a message from the server. */
export const moving = (all: TitleCard[]) => all.some((t) => t.standing.state === 'downloading');
export const kindOf = (kind: TitleKind) => (kind === 'series' ? 'Series' : 'Movie');

const DAY = 86_400_000;
const today = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
const show = (day: string, o: Intl.DateTimeFormatOptions) => new Date(day).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
/** "4 March", with the year when it is another one. A day from the server has no hour, so no time zone may move it. */
export const date = (day: string) => show(day, { day: 'numeric', month: 'long', ...(day.slice(0, 4) === String(new Date().getFullYear()) ? {} : { year: 'numeric' }) });
/** "today", "tomorrow", "on Friday", "on 4 March" */
export function when(day: string) {
  const n = Math.round((Date.parse(day) - today()) / DAY);
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 1 && n < 7 ? `on ${show(day, { weekday: 'long' })}` : `on ${date(day)}`;
}

/** Where a title stands, for a card or a line. */
export function where(s: Standing): Said {
  if (s.kind === 'onTheWay' && s.state) return say({ ...s, state: s.state });
  if (s.kind === 'part' && s.seasonsMissing && s.seasonsHere) return { tone: 'ready', icon: 'play', text: `${many(s.seasonsHere, 'season')} here` };
  if (s.kind !== 'none') return { tone: 'ready', icon: 'play', text: 'In the library' };
  return { tone: 'off', icon: 'plus', text: 'Not here yet' };
}

// ---------- Cards ----------

export function Card({ of: t, sub }: { of: TitleCard; sub?: string }) {
  const w = where(t.standing);
  return (
    <Go className="card" to={`/title/${t.id}`} state={{ name: t.name, none: !t.hasPoster }}>
      <Poster id={t.id} title={t.name} quiet none={!t.hasPoster} />
      <b>{t.name}</b>
      {sub === undefined ? <small className={`me-st ${w.tone}`}><Icon name={w.icon} /><span>{w.text}</span></small> : <small>{sub}</small>}
    </Go>
  );
}

/** A row of posters that slides. Past its end it starts again, so an arrow always does something. */
export function Shelf({ k, head, all, titles }: { k: string; head: string; all?: string; titles: TitleCard[] }) {
  const shelf = useRef<HTMLDivElement>(null);
  const slide = (way: 1 | -1) => {
    const s = shelf.current!, end = s.scrollWidth - s.clientWidth, x = s.scrollLeft;
    s.scrollTo({ left: way < 0 ? (x < 4 ? end : x - s.clientWidth * 0.8) : x > end - 4 ? 0 : x + s.clientWidth * 0.8, behavior: calm() ? 'auto' : 'smooth' });
  };
  if (!titles.length) return null;
  return (
    <section className="me-sec" data-k={`sh-${k}`}>
      <header>
        <h2>{head}</h2>
        {all && <Button plain to={all}>Show all</Button>}
        <span className="me-arrows"><Button round icon="back" label={`${head}, back`} onClick={() => slide(-1)} /><Button round icon="next" label={`${head}, more`} onClick={() => slide(1)} /></span>
      </header>
      <div className="me-shelf" data-shelf={k} ref={shelf}>{titles.map((t) => <Card key={t.id} of={t} />)}</div>
    </section>
  );
}

export const StandingTag = ({ of }: { of: Standing }) => { const w = where(of); return of.kind === 'none' ? <span className="me-none">Not here yet</span> : <Tag tone={w.tone} icon={w.icon}>{w.text}</Tag>; };

/** The poster in the room. What it throws on the wall behind it is the poster itself, out of focus. */
export const Stand = ({ id, title, none, land }: { id: string; title: string; none?: boolean; land?: boolean }) => (
  <div className="me-stand">
    {!none && <i className="me-lamp" style={{ backgroundImage: `url('/api/art/${encodeURIComponent(id)}/poster')` }} />}
    <Poster id={id} title={title} quiet none={none} land={land} />
  </div>
);

export const Rating = ({ of }: { of: number }) => <span className="me-rate"><Icon name="star" /><span>{of.toFixed(1)}<i className="me-sr"> out of 10</i></span></span>;

// ---------- The bar ----------

export const Pick = ({ label, value, items, onChange }: { label: string; value: string; items: [value: string, text: string][]; onChange: (v: string) => void }) => (
  <span className="me-pick">
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>{items.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
    <Icon name="updown" />
  </span>
);

export function Find({ value, onChange, onEnter, onPress, input: given, autoFocus }: { value: string; onChange: (v: string) => void; onEnter?: () => void; onPress?: () => void; input?: RefObject<HTMLInputElement | null>; autoFocus?: boolean }) {
  const own = useRef<HTMLInputElement>(null), input = given ?? own;
  return (
    <span className="me-find" onClick={onPress}>
      <Icon name="search" />
      <input ref={input} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onEnter?.(); if (e.key === 'Escape' && value) onChange(''); }} placeholder="Movies, series, people" aria-label="Search movies, series and people" autoComplete="off" spellCheck={false} enterKeyHint="search" autoFocus={autoFocus} />
      {value && <button type="button" aria-label="Clear the search" onClick={(e) => { e.stopPropagation(); onChange(''); input.current?.focus(); }}><Icon name="close" /></button>}
    </span>
  );
}

/** The movie database is away, so this may be old. */
export const Old = ({ since }: { since: string | null | undefined }): ReactNode => since && <p className="me-old" role="status"><Icon name="clock" /><span>The movie database doesn't answer right now. This is from {date(since.slice(0, 10))}.</span></p>;

/** Load for what comes from the movie database. Without a key trying again doesn't help, so it says what does. */
export function FromDatabase<T>({ of, children }: ComponentProps<typeof Load<T>>) {
  const me = usePerson(), code = of.data === undefined && of.error instanceof ApiProblem ? of.error.code : '';
  if (code !== 'no-key' && code !== 'key-refused') return <Load of={of}>{children}</Load>;
  const gone = code === 'no-key';
  return (
    <Empty icon="film" title={gone ? 'No key for the movie database' : "The movie database doesn't accept the key"} action={runs(me) && <Button main to="/settings/tmdb">{gone ? 'Add a key' : 'Put in a new one'}</Button>}>
      {`movo gets titles, posters and episodes from there.${runs(me) ? (gone ? ' The key is free.' : '') : ' The person who runs movo can add a key.'}`}
    </Empty>
  );
}
