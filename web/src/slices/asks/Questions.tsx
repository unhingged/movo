import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ApiProblem } from '../../api/client';
import type { CheckView } from '../../api/types';
import { Button, Code, gb, Group, Icon, Load, many, Note, Poster, Row, Toggle, useToast } from '../../kit';
import { useWaiting } from '../downloads/api';
import { RemoveSheet } from '../downloads/RemoveSheet';
import { alone, answered, files as tell, leaveFolder, refile, useAsksOf, useClear, useNext, which, yes, type Done, type Which } from './api';
import { Outs, Picks, type Act } from './answers';
import { Asking } from './Asking';
import { ClearSheet } from './ClearSheet';
import { leave } from './leave';
import { filmsOf, last, ofDownload, ofFiles, parts, type Ask, type One } from './model';
import { More } from './More';
import { Search } from './Search';
import './asks.css';

/** What was answered last, and how it goes back. all: the questions it answered. */
interface Said { k: number; q: Ask; all: Which[]; say: string; done: Promise<Done>; undo: boolean }
interface State {
  skip: Which[]; gone: Which[]; apart: string[]; said: Said[];
  /** The one to show now: after Undo, or while something about it is open. */
  at?: string;
  /** It came back with Undo, and may not be in movo's answer yet. */
  back?: Ask;
  /** Somebody said no to the good guess of this one. */
  no?: string;
  more?: string;
  /** How many were answered here. */
  n: number;
  /** With every step the question that is on the page now gets the cursor. */
  step: number;
  wrong?: { id: string; title: string; text: string };
}
const FIRST: State = { skip: [], gone: [], apart: [], said: [], n: 0, step: 0 };
let made = 0;

/** The second half of a double press belongs to the question before. */
const second = (e: MouseEvent) => e.detail > 1 && !!(e.target as Element).closest('.as-do, .as-grid, .as-two, .as-said');

/** small: in the setup guide, where only the question and its answers stand. onLight: the title whose poster lights the room. */
export function Questions({ small = false, onLight }: { small?: boolean; onLight?: (id: string | null) => void }) {
  const [params] = useSearchParams(), titleId = small ? null : params.get('title'), from = small ? 'library' : params.get('from'), come = small ? undefined : params.get('id') ?? undefined, navigate = useNavigate(), toast = useToast();
  const [s, set] = useState(FIRST), put = (p: Partial<State> | ((s: State) => Partial<State>)) => set((now) => ({ ...now, ...(typeof p === 'function' ? p(now) : p) }));
  const first = s.at ?? (s.n || s.step ? undefined : come), out = useMemo(() => [...s.skip.slice(-250), ...s.gone.slice(-30)].map((x) => x.id), [s.skip, s.gone]);
  const { files, loads } = useNext({ first, without: out, apart: s.apart, loads: !small }), waiting = useWaiting(), wrong = useAsksOf(titleId), [bulk, setBulk] = useState(false), [remove, setRemove] = useState<CheckView>(), [picked, setPicked] = useState<string>();
  const box = useRef<HTMLDivElement>(null), press = useRef<Element | null>(null), fixing = !!titleId && !s.n;

  const all = useMemo(() => {
    const hidden = new Set([...s.skip, ...s.gone].map((x) => x.id)), f = (files.data?.of.items ?? []).map(ofFiles), l = (loads.data?.of ?? []).map(ofDownload), open = (from === 'library' ? [...f, ...l] : [...l, ...f]).filter((q) => !hidden.has(q.id));
    return s.back && !open.some((q) => q.id === s.back!.id) ? [s.back, ...open] : open;
  }, [files.data, loads.data, s.skip, s.gone, s.back, from]);
  // What was answered a moment ago is still in the number movo gave
  const late = (load: boolean, without: string[] = []) => [...s.skip, ...s.gone].filter((x) => x.load === load && !without.includes(x.id)).length;
  const loadsLeft = small ? 0 : (loads.data?.of.length ?? 0) < 40 ? (loads.data?.of.length ?? 0) - late(true, loads.data?.without) : waiting - [...s.skip].filter((x) => x.load).length;
  const n = Math.max(all.length, (files.data?.of.questions ?? 0) - late(false, files.data?.without) + loadsLeft), ready = !!files.data && (small || !!loads.data), odd = wrong.data?.map(ofFiles) ?? [];
  const q = fixing ? s.back ?? (odd.length === 1 ? odd[0] : odd.find((x) => x.id === picked)) : all.find((x) => x.id === s.at) ?? (first ? all.find((x) => x.id === first || x.f?.sets.includes(first)) : undefined) ?? all[0];
  const sure = useClear(ready && !fixing && !small && n > 1), clear = useMemo(() => { const hidden = new Set([...s.skip, ...s.gone].map((x) => x.id)); return [...(loads.data?.of ?? []).map(ofDownload).filter((x) => x.clear), ...(sure.data ?? []).map(ofFiles)].filter((x) => !hidden.has(x.id)).slice(0, 200); }, [sure.data, loads.data, s.skip, s.gone]);
  const lit = !fixing && q?.title && !q.title.none ? q.title.id : null;
  // With the question, not a moment after it
  useLayoutEffect(() => onLight?.(lit), [lit]);

  // The question gets the cursor, so a screen reader reads it and Enter answers it
  useLayoutEffect(() => {
    if (!s.step) return;
    if (!small) document.querySelector('.web-shell main')?.scrollTo({ top: 0 });
    box.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }, [s.step]);

  const go = (q: Ask, say: string, run: () => Promise<Done>, how: 'yes' | 'skip', ids: Which[] = [which(q)]) => {
    leave(how, press.current);
    press.current = null;
    const k = ++made, done = run(), mine = new Set(ids.map((x) => x.id));
    put((s) => ({ gone: [...s.gone, ...ids], at: undefined, back: undefined, no: undefined, more: undefined, wrong: undefined, n: s.n + 1, step: s.step + 1, said: [...s.said, { k, q, all: ids, say, done, undo: true }] }));
    done.then((d) => {
      put((s) => ({ said: s.said.map((x) => (x.k === k ? { ...x, say: d.say ?? x.say, undo: !!d.undo } : x)) }));
      // A download goes on its way after a few seconds, and then nobody can take it back
      if (d.short) setTimeout(() => put((s) => ({ said: s.said.filter((x) => x.k !== k) })), 7500);
    }, (e: Error) => {
      if (e instanceof ApiProblem && e.code === 'answered') { put((s) => ({ said: s.said.filter((x) => x.k !== k) })); toast(e.message); return; }
      const i = e.message.search(/\.\s/), [title, text] = i < 0 ? [e.message.replace(/\.$/, ''), ''] : [e.message.slice(0, i), e.message.slice(i + 2)];
      put((s) => ({ said: s.said.filter((x) => x.k !== k), gone: s.gone.filter((x) => !mine.has(x.id)), at: q.id, back: titleId ? undefined : q, n: s.n - 1, step: s.step + 1, wrong: { id: q.id, title, text } }));
    }).finally(() => void answered());
  };
  const undo = () => {
    const u = s.said.at(-1);
    if (!u?.undo) return;
    const mine = new Set(u.all.map((x) => x.id));
    put((s) => ({ said: s.said.slice(0, -1), gone: s.gone.filter((x) => !mine.has(x.id)), at: u.q.id, back: u.q, no: undefined, more: undefined, n: u.q.f?.was ? 0 : s.n, step: s.step + 1 }));
    u.done.then((d) => d.undo?.()).catch((e: Error) => toast(e.message)).then(answered).then(() => put((s) => (s.back?.id === u.q.id ? { back: undefined } : {})), () => undefined);
  };

  /** It is this title. One press, and the next question comes. */
  const is = (q: Ask, t: One, o?: Parameters<typeof yes>[2]) => {
    if (q.f?.was) return go(q, `It's ${t.name}`, () => (q.f!.ours ? refile(q.f!.was!, t.id, `It's ${t.name}`) : tell([{ sets: q.f!.sets, titleId: t.id, was: q.f!.was }])), 'yes');
    if (q.f) return go(q, `It's ${t.name}`, () => tell([{ sets: q.f!.sets, titleId: t.id, was: null }]), 'yes');
    const other = t.id !== q.title?.id, on = other && q.c!.asked.id && t.id !== q.c!.asked.id && !q.c!.byHand ? `. movo keeps looking for ${q.c!.asked.name}` : '';
    go(q, `${t.name} goes into the library${on}`, () => yes(q.id, `${t.name} is in the library${on}`, { ...o, change: other ? { titleId: t.id } : o?.change }), 'yes');
  };
  const skip = () => { if (!q) return; leave('skip'); put((s) => ({ skip: [...s.skip, which(q)], at: undefined, back: undefined, no: undefined, more: undefined, wrong: undefined, step: s.step + 1 })); };
  const act = {
    yes: () => q?.title && is(q, q.title), is: (t: One) => q && is(q, t), skip, undo,
    film: (path: string) => q && go(q, `${q.title!.name} goes into the library`, () => yes(q.id, `${q.title!.name} is in the library`, { change: { film: path } }), 'yes'),
    rule: (folderId: string, always: boolean) => q && go(q, `${q.title!.name} goes into the library`, () => yes(q.id, `${q.title!.name} is in the library`, { always, change: { folderId } }), 'yes'),
    no: () => q && put((s) => ({ no: q.id, at: q.id, more: undefined, step: s.step + 1 })), back: () => put((s) => ({ no: undefined, step: s.step + 1 })),
    more: () => q && put((s) => ({ more: s.more === q.id ? undefined : q.id, at: q.id })),
    out: () => q && go(q, q.files > 1 ? `${q.files} files are left out` : `${last(q.file)} is left out`, () => tell([{ sets: q.f!.sets, titleId: null, was: null }]), 'skip'),
    folder: () => { const l = q?.f?.leave; if (!l) return; go(q!, `${l.name} is left out`, () => leaveFolder(l.path), 'skip', all.filter((x) => x.f?.leave?.path === l.path).map(which)); },
    alone: () => q && go(q, q.mode === 'more' ? 'It stays out of the library' : `movo leaves ${q.title?.name ?? 'it'} to ${q.c!.app ?? 'the download app'}`, () => alone(q.id), 'skip'),
    apart: () => { const t = q?.f?.together; if (t) put((s) => ({ apart: [...s.apart, t], at: q.id, more: undefined, step: s.step + 1 })); },
    remove: () => setRemove(q?.c),
  };
  const several = (some: Ask[]) => {
    const f = some.filter((x) => x.f), l = some.filter((x) => x.c);
    setBulk(false);
    go(some[0]!, `${many(some.length, 'title')} sorted`, async () => {
      const done: Done[] = f.length ? [await tell(f.map((x) => ({ sets: x.f!.sets, titleId: x.title!.id, was: null })))] : [];
      for (const x of l) done.push(await yes(x.id, ''));
      return { undo: async () => { await Promise.all(done.map((d) => d.undo?.())); }, short: l.length > 0 };
    }, 'yes', some.map(which));
  };
  useKeys(box, act, q);

  const top = !fixing && <Top n={n} said={s.said.at(-1)} clear={small ? [] : clear} total={n} onUndo={undo} onBulk={() => setBulk(true)} />;
  const failed = s.wrong && s.wrong.id === q?.id && <Note tone="fail" title={s.wrong.title}>{s.wrong.text}</Note>;
  return (
    <div className={`as ${small ? 'small' : ''}`} ref={box} onClickCapture={(e) => {
      press.current = (e.target as Element).closest('.as-pick');
      if (second(e)) { e.stopPropagation(); e.preventDefault(); }
    }} onMouseDownCapture={(e) => { if (second(e)) e.preventDefault(); }}>
      {top}
      {failed}
      {fixing ? <Load of={wrong}>{() => (q ? <Question key={q.id} q={q} next={[]} s={s} act={act} small={small} onCancel={() => (odd.length > 1 ? setPicked(undefined) : void navigate(-1))} /> : odd.length ? <WhichFile of={odd} onPick={setPicked} /> : <End been={0} skipped={0} title />)}</Load>
        : <Load of={{ data: ready || undefined, error: files.error ?? loads.error, refetch: () => { void files.refetch(); void loads.refetch(); } }}>{() => (q ? <Question key={`${q.id}${s.no === q.id ? '-no' : ''}`} q={q} next={all.filter((x) => x !== q && x.title).slice(0, 2)} s={s} act={act} small={small} /> : <End been={s.n} skipped={s.skip.length} title={!!titleId} small={small} onAgain={() => put((s) => ({ skip: [], step: s.step + 1 }))} />)}</Load>}
      {bulk && <ClearSheet of={clear} onClose={() => setBulk(false)} onYes={several} />}
      {remove && <RemoveSheet check of={{ id: remove.id, requestId: remove.requestId, title: remove.asked.id ? remove.asked : remove.title, app: remove.app }} onClose={() => setRemove(undefined)} onDone={() => { leave('skip'); put((s) => ({ gone: [...s.gone, { id: remove.id, load: true }], at: undefined, back: undefined, no: undefined, more: undefined, step: s.step + 1 })); }} />}
    </div>
  );
}

function Top({ n, said, clear, total, onUndo, onBulk }: { n: number; said?: Said; clear: Ask[]; total: number; onUndo: () => void; onBulk: () => void }) {
  return (
    <div className="as-top">
      <p className="as-left" role="status">{n > 0 && <><b>{n}</b> left</>}</p>
      {clear.length > 1 && <Button className="as-bulk" onClick={onBulk}>{clear.length === total ? `Yes to all ${clear.length}` : `Yes to the ${clear.length} clear ones`}</Button>}
      <p className="as-said" role="status" data-k="said">{said && <><span key={said.k} data-k={`said-${said.k}`}><Icon name="check" />{said.say}</span>{said.undo && <Button plain hint="Z" label={`Undo: ${said.say}`} onClick={onUndo}>Undo</Button>}</>}</p>
    </div>
  );
}

const Facts = ({ of: q }: { of: Ask }) => (
  <ul className="as-facts" data-k={`f-${q.id}`}>
    {q.facts.map((f) => <li key={f.text + (f.path ?? '')} className={f.tone}><Icon name={f.icon} label={f.tone === 'ok' ? 'Fits' : f.tone === 'odd' ? 'Odd' : undefined} /><span>{f.text}{f.path && <code className="mono" data-k={f.after === undefined ? undefined : f.path}>{f.path}</code>}{f.after}</span></li>)}
  </ul>
);

/** A long name breaks after its dots and slashes. */
const breaks = (text: string): ReactNode[] => text.split(/(?<=[/\\._])/).flatMap((x, i) => (i ? [<wbr key={i} />, x] : [x]));
const Name = ({ of: q }: { of: Ask }) => <p className="as-file"><code className="mono">{parts(q.file, q.read).map(([text, read], i) => (read ? <mark key={i}>{breaks(text)}</mark> : <span key={i}>{breaks(text)}</span>))}</code>{q.files > 1 && <small>and {q.files - 1} more</small>}</p>;

function Question({ q, next, s, act, small, onCancel }: { q: Ask; next: Ask[]; s: State; act: Act; small: boolean; onCancel?: () => void }) {
  const no = s.no === q.id, find = no || q.mode === 'what', heap = q.mode === 'what' && q.files > 1 && !!q.f?.leave, h = no ? (q.title ? `What is it, if not ${q.title.name}?` : 'What is it then?') : q.h, more = s.more === q.id, films = q.c ? filmsOf(q.c) : [];
  const text = <div className="as-text" data-k={`t-${q.id}${no ? '-no' : ''}`}><h2 tabIndex={-1}>{h}</h2>{q.sub && !no && <p className="soft">{q.sub}</p>}{!no && q.why && <p className="as-why">{q.why}</p>}<Name of={q} /></div>;
  const skip = onCancel ? <Button big plain onClick={onCancel}>Cancel</Button> : <Button big plain hint="S" onClick={act.skip}>Skip</Button>, rest = <More q={q} open={more} act={act} />;
  if (find || q.mode === 'which')
    return (
      <article className="as-one wide">
        {text}
        {heap && !no && <Outs q={q} act={act} />}
        {find ? <Search q={q} no={no} onPick={act.is} /> : <Picks of={q.titles} label={q.h} best={q.best} k={q.id} onPick={act.is} />}
        <div className="as-do">{no ? <Button big onClick={act.back}>Never mind</Button> : !find && <Button big hint="N" onClick={act.no}>None of these</Button>}{skip}</div>
        {find ? <>{!no && <Facts of={q} />}{heap && !no ? rest : <Outs q={q} act={act} />}</> : <><Facts of={q} />{rest}</>}
      </article>
    );
  return (
    <article className="as-one">
      <div className={`as-deck ${s.back?.id === q.id ? 'back' : ''}`} aria-hidden="true">{[q, ...next].map((x, i) => <span key={x.id} className={`as-card n${i}`} data-k={`as-${x.id}`}><Poster id={x.title!.id} title={x.title!.name} quiet none={x.title!.none} /></span>).reverse()}</div>
      <div className="as-ask">
        {text}
        {q.mode === 'film' && <Ways label={q.h} of={films.map((f) => [f.path, f.title ?? f.name, f.name, gb(f.size)])} icon="film" onPick={act.film} foot={`The ${films.length > 2 ? 'others stay' : 'other one stays'} in the download folder.`} />}
        {q.mode === 'rule' && <Rules q={q} act={act} />}
        {q.mode === 'no' && q.c!.howTitle && !q.c!.canFile && q.c!.howText && <Note tone="need" title={q.c!.howTitle}>{q.c!.howText}</Note>}
        <div className="as-do">
          {q.mode === 'more' ? <><Button main big icon="check" hint="↵" onClick={act.yes}>Keep it</Button><Button big hint="N" onClick={act.alone}>Leave it out</Button></>
            : q.mode === 'no' ? <Button main big onClick={q.c!.byHand ? act.alone : act.remove}>{q.c!.byHand ? 'Leave it alone' : 'Remove it'}</Button>
              : (q.mode === 'is' || q.mode === 'add') && <><Button main={!small} big icon="check" hint="↵" label={q.mode === 'add' ? `Yes, add ${q.title!.name}` : `Yes, it's ${q.title!.name}`} onClick={act.yes}>Yes</Button>{q.mode === 'add' ? <Button big hint="N" onClick={q.c!.byHand ? act.alone : act.remove}>{q.c!.byHand ? 'No, leave it alone' : 'No, remove it'}</Button> : <Button big hint="N" onClick={act.no}>No, another one</Button>}</>}
          {skip}
        </div>
        {q.c?.stays && <p className="as-note">If you leave it out, the files stay in {q.c.stays}.</p>}
        <Facts of={q} />
        {rest}
      </div>
    </article>
  );
}

function Ways({ label, of, icon, onPick, foot }: { label: string; of: [id: string, title: string, path: string, sub: string][]; icon: 'film' | 'folder'; onPick: (id: string) => void; foot?: string }) {
  return <><div className="as-two" role="group" aria-label={label}>{of.map(([id, title, path, sub], i) => <button key={id} type="button" className="as-way" onClick={() => onPick(id)}><Icon name={icon} /><span><b>{title}</b><code className="mono">{path}</code>{sub && <small>{sub}</small>}</span><kbd aria-hidden="true">{i + 1}</kbd></button>)}</div>{foot && <p className="as-note">{foot}</p>}</>;
}

function Rules({ q, act }: { q: Ask; act: Act }) {
  const [always, setAlways] = useState(false);
  return (
    <>
      <Ways label={q.h} of={q.c!.rules.map((f) => [f.id, f.says ?? f.path, f.path, ''])} icon="folder" onPick={(id) => act.rule(id, always)} />
      <label className="as-next"><span><b>Do the same next time</b><small>Then movo stops asking when both fit</small></span><Toggle on={always} onChange={setAlways} label="Do the same next time" /></label>
    </>
  );
}

const WhichFile = ({ of, onPick }: { of: Ask[]; onPick: (id: string) => void }) => (
  <article className="as-one wide">
    <div className="as-text"><h2 tabIndex={-1}>Which file is something else?</h2><p className="as-why">{many(of.length, 'copy', 'copies')} of {of[0]!.title?.name ?? 'this title'} are in the library.</p></div>
    <Group>{of.map((q) => <Row key={q.id} icon="film" title={<Code>{last(q.file)}</Code>} sub={`${gb(q.f!.size)}, in ${q.f!.folder}`} onClick={() => onPick(q.id)} />)}</Group>
  </article>
);

function End({ been, skipped, title, small, onAgain }: { been: number; skipped: number; title?: boolean; small?: boolean; onAgain?: () => void }) {
  return (
    <>
      <div className="as-end" data-k="end">
        <Icon name="checkcircle" />
        <h2 tabIndex={-1}>{skipped ? "That's all for now" : been ? 'All sorted' : 'movo has no questions'}</h2>
        <p>{skipped ? `You skipped ${skipped}. Nothing happened to ${skipped === 1 ? 'it' : 'them'}.` : been ? "movo asks here when it isn't sure again." : "It asks here when it isn't sure what a file is."}</p>
        {skipped ? <Button big onClick={onAgain}>Look at them again</Button> : title && been > 0 && <Button big to="/library">Back to the library</Button>}
      </div>
      {!skipped && !small && <Asking />}
    </>
  );
}

/** Enter for yes, a number for a poster, N, S and Z. A key that is held down counts once. */
function useKeys(box: React.RefObject<HTMLDivElement | null>, act: Act, q?: Ask) {
  const now = useRef({ act, q });
  useEffect(() => { now.current = { act, q }; });
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const el = box.current, { act, q } = now.current;
      if (!el || !q || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || document.querySelector('.mv > .over') || !el.querySelector('.as-one')) return;
      const at = document.activeElement as HTMLElement | null, typing = !!at?.matches('input, select, textarea'), own = !!at?.closest('button, a, input, select, textarea, summary'), picks = [...el.querySelectorAll<HTMLElement>('.as-pick, .as-way')];
      if (at && at !== document.body && !el.contains(at) && !at.matches('main')) return;
      const hit = (b?: HTMLElement | null) => { if (!b) return; e.preventDefault(); if (!e.repeat) b.click(); };
      const button = (label: string) => [...el.querySelectorAll<HTMLElement>('.as-do button')].find((b) => b.querySelector('kbd')?.textContent === label);
      if (e.key === 'Escape') { if (el.querySelector('[data-no]')) { e.preventDefault(); act.back(); } return; }
      if (typing) { if (e.key === 'Enter' && at!.closest('.as-seek')) hit(picks[0]); return; }
      if (e.key === 'Enter') { if (e.repeat) e.preventDefault(); else if (!own) hit(button('↵')); return; }
      if (/^[1-9]$/.test(e.key)) { hit(picks[+e.key - 1]); return; }
      if (/^Arrow/.test(e.key)) { if (!picks.length) return; const i = picks.indexOf(at!); e.preventDefault(); picks[Math.max(0, Math.min(picks.length - 1, i < 0 ? 0 : i + (/Right|Down/.test(e.key) ? 1 : -1)))]!.focus(); return; }
      const k = e.key.toLowerCase();
      if (k === 's' || k === 'n') hit(button(k.toUpperCase())); else if (k === 'z') { e.preventDefault(); if (!e.repeat) act.undo(); }
    };
    document.addEventListener('keydown', keys);
    return () => document.removeEventListener('keydown', keys);
  }, []);
}
