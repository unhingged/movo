import { Fragment, useEffect, useLayoutEffect, useReducer, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { usePerson } from '../../api/me';
import type { TitleCard, TitleView } from '../../api/types';
import { Button, Frames, Group, Icon, many, Poster, Row, Sheet, Slot, Waiting } from '../../kit';
import { come } from '../../kit/move';
import { answer, held, real } from './answer';
import { useStop, WatchActs } from '../play/Parts';
import { useAsked, useElsewhere, usePlace } from './api';
import { FIRST, have, load, NONE, within } from './pictures';
import { length } from './pieces';
import { Scores } from './Scores';
import { recall, store } from './storage';
import { Trailer } from './Trailer';
import { age, years } from './words';

type Known = Pick<TitleCard, 'id' | 'hasBackdrop' | 'hasLettering'>;

/** What there is of its pictures. Until they are loaded nobody knows, unless Discover showed them a moment ago. */
function usePictures(t: Known | undefined) {
  const [, draw] = useReducer((n: number) => n + 1, 0), [late, setLate] = useState(false), has = t && have.get(t.id);
  useEffect(() => {
    if (!t) return;
    let here = true;
    const all = load(t);
    void all.then(() => { if (here) draw(); });
    void within(FIRST, all).then(() => { if (here) setLate(true); });
    return () => { here = false; };
  }, [t?.id, t?.hasBackdrop, t?.hasLettering]);
  return { has: has ?? NONE, sure: !!has || late || (!!t && !t.hasBackdrop && !t.hasLettering) };
}

/** The wide picture and the words on it: one line with what it is, the scores, whether it is here, and what can be done. known: what a list said about it already. */
export function Top({ id, of: t, known, name, none }: { id: string; of: TitleView | undefined; known: Known | undefined; name: string | undefined; none: boolean }) {
  const box = useRef<HTMLElement>(null), { has, sure } = usePictures(known ?? (have.has(id) ? { id, hasBackdrop: true, hasLettering: true } : undefined)), first = useRef({ words: !!t, picture: !!has.wide, name: !!name }).current;
  const wide = sure ? !!has.wide : known?.hasBackdrop ?? !none, waits = !has.name && !sure && !!known?.hasLettering, [tube, setTube] = useState(0), [bye, setBye] = useState(false), plays = tube > 0 && !bye;
  const size = !name ? '' : name.length > 40 ? 'longer' : name.length > 20 ? 'long' : '';

  useEffect(() => {
    const e = box.current!, main = e.closest('main')!, look = () => e.setAttribute('data-mo-at', main.scrollTop > e.offsetHeight - 130 ? 'past' : main.scrollTop > 8 ? 'on' : '');
    look();
    main.addEventListener('scroll', look, { passive: true });
    return () => main.removeEventListener('scroll', look);
  }, []);
  // The words come after the page when it had to ask for them
  useLayoutEffect(() => { if (t && !first.words) come(box.current!.closest('main')!, first.name ? box.current!.querySelector('h1') : null); }, [!!t]);

  // ---------- The trailer ----------
  const focus = (q: string) => box.current?.querySelector<HTMLElement>(q)?.focus({ preventScroll: true });
  const open = () => { setBye(false); setTube((n) => n + 1); box.current!.closest('main')!.scrollTop = 0; };
  const close = () => { if (plays) setBye(true); };
  useEffect(() => { if (plays) focus('.ti-shut'); }, [tube]);
  useEffect(() => {
    if (!bye) return;
    focus('.ti-play-it');
    const end = setTimeout(() => { setTube(0); setBye(false); }, 170);
    return () => clearTimeout(end);
  }, [bye]);
  useEffect(() => {
    if (!plays) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.over:not(.mo-fx *)')) close(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [plays]);

  return (
    <section ref={box} className={`ti-top ${wide ? '' : 'plain'} ${plays ? 'playing' : ''}`} data-k={`h-${id}`}>
      <div className="ti-room" aria-hidden="true">
        <div className={`ti-wide ${wide ? '' : 'soft'}`}>
          {has.wide ? <img src={has.wide} alt="" decoding="sync" className={first.picture ? undefined : 'late'} /> : !wide && !none && <i style={{ backgroundImage: `url('/api/art/${encodeURIComponent(id)}/poster')` }} />}
        </div>
      </div>
      <div className="ti-post" data-land={wide ? 'full' : 'top'} data-ghost={wide ? '' : undefined} aria-hidden="true">{!(wide && none) && <Poster id={id} title={name ?? ''} quiet none={none} />}</div>
      <div className="ti-say" inert={plays}>
        {name && <h1 className={has.name || waits ? 'ti-logo' : size}>{has.name || waits ? <><span className="ti-sr">{name}</span>{has.name ? <img src={has.name} alt="" decoding="sync" className={has.dark ? 'dark' : ''} /> : <i className="ti-wait" />}</> : name}</h1>}
        {t ? <Words of={t} onTrailer={open} /> : <Waiting />}
      </div>
      {t && tube > 0 && <Trailer key={tube} of={t.trailers} name={t.name} onAgain={open} onClose={close} />}
    </section>
  );
}

const dot = <i aria-hidden="true">·</i>;

/** One line, or two: what kind of film it is goes to a line of its own when both don't fit. --n is about how many letters there are. */
function Facts({ of: t }: { of: TitleView }) {
  const n = real(t).length, seasons = t.kind === 'series', printed = t.age && age(t.age), g = t.genres.join(', ');
  const all: [string, ReactNode][] = [];
  const add = (text: string | null | 0 | undefined, node?: ReactNode) => { if (text) all.push([text, node ?? <span>{text}</span>]); };
  add(years(t)); add(seasons ? n && many(n, 'season') : t.minutes && length(t.minutes)); if (printed) add(printed[0], <span className="ti-age" aria-label={printed[1]} role={printed[1] ? 'img' : undefined}>{printed[0]}</span>);
  if (!all.length && !g) return null;
  return (
    <p className="ti-facts" style={{ '--n': all.reduce((s, [x]) => s + x.length, g.length), '--d': all.length } as CSSProperties}>
      <span>
        {all.length > 0 && <span>{all.map(([text, node], i) => <Fragment key={text}>{i > 0 && dot}{node}</Fragment>)}</span>}
        {all.length > 0 && g && dot}
        {g && <span>{g}</span>}
      </span>
    </p>
  );
}

/** What few people need. Only for homes that have Jellyfin too. */
function More({ of: t }: { of: TitleView }) {
  const link = useElsewhere(t.id, true), [open, setOpen] = useState(false);
  if (!link) return null;
  return (
    <>
      <Button round icon="more" label="More" onClick={() => setOpen(true)} />
      {open && <Sheet title={t.name} size="s" cancel="Close" onClose={() => setOpen(false)}><Group><Row icon="open" title="Open in Jellyfin" sub="In a new tab" href={link} onClick={() => setOpen(false)} /></Group></Sheet>}
    </>
  );
}

function Words({ of: t, onTrailer }: { of: TitleView; onTrailer: () => void }) {
  const me = usePerson(), here = held(t), place = usePlace(t), said = answer(t, me, useAsked(t.id, true).data, place), stop = useStop(t.id, here), a = stop && said.tone === 'ready' ? { ...said, ...stop } : said, key = `movo.trailer.${me.id}`, [used, setUsed] = useState(() => !!recall(key));
  const trailer = t.trailers.length > 0 && <Button icon="film" className="ti-play-it" label="Play the trailer, from YouTube" onClick={() => { store(key, '1'); setUsed(true); onTrailer(); }}>Trailer</Button>;
  return (
    <>
      <Facts of={t} />
      <Scores of={t.scores} />
      <div className={`ti-answer ${a.tone}`} data-k="answer" role="status">
        <Icon name={a.icon} />
        <div><b>{a.head}</b>{a.sub.trim() && <p>{a.sub}</p>}{a.frames && t.request && <Frames of={t.request} big />}</div>
        <Slot name="title-line" titleId={t.id} />
      </div>
      {/* The trailer stands next to the main button. Without a main button it doesn't become one: movo's own things come first */}
      <div className={`acts ti-acts ${here ? 'wa-acts' : ''}`}>
        {here ? <><WatchActs of={t} from={place?.next}>{trailer}<Slot name="title-action" titleId={t.id} /></WatchActs><More of={t} /></> : <Slot name="title-action" titleId={t.id} second={trailer} />}
      </div>
      {trailer && !used && <p className="ti-why tube">The trailer comes from YouTube, only when you press it.</p>}
    </>
  );
}
