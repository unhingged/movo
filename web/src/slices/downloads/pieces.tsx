import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PlaceChoice, TagView, TitleRef, Trial } from '../../api/types';
import { Button, Code, Icon, Note, Poster } from '../../kit';
import { arrows } from '../catalogue/TitlePicker';
import { parts, said } from './api';
import './downloads.css';

export const Small = ({ of: t }: { of: TitleRef }) => <Poster id={t.id} title={t.name} size="s" quiet none={!t.id} />;

// ---------- A test that shows what it does ----------

interface Shown { text: string; say?: string | null; state: 'wait' | 'run' | 'ok' | 'bad' }
/** What went wrong. It belongs to its field while that has the text it had. */
interface Fail { field: string | null; was: unknown; title: string; text: string; fix: string | null }
const PACE = 480, wait = () => new Promise((done) => setTimeout(done, PACE));

/** Runs a test on the server and shows its steps one after another. of: where its steps are in the answer. done: everything worked. */
export function useTest<A, T>(ask: (what: A) => Promise<T>, of: (answer: T) => Trial, done: (answer: T, what: A) => void) {
  const [steps, setSteps] = useState<Shown[]>([]), [fail, setFail] = useState<Fail | null>(null), [busy, setBusy] = useState(false), turn = useRef(0);
  useEffect(() => () => { turn.current++; }, []);
  const clear = () => { turn.current++; setSteps([]); setFail(null); setBusy(false); };
  /** plan: the steps it will have, as far as the page knows. fields: what is typed right now, by the names the server uses. */
  async function run(what: A, plan: string[], fields: Record<string, unknown> = {}) {
    const my = ++turn.current, live = () => turn.current === my;
    const show = (all: { text: string; say?: string | null }[], now: number, state: Shown['state']) => setSteps(all.map((s, i) => ({ text: s.text, say: s.say, state: i < now ? 'ok' : i > now ? 'wait' : state })));
    const wrong = (message: string, field: string | null, fix: string | null) => { const [title, text] = parts(message), mine = field && field in fields ? field : null; setFail({ field: mine, was: mine && fields[mine], title, text, fix }); };
    // The pressed button goes, and the keyboard stays in the sheet
    const at = document.activeElement;
    if (at && !/INPUT|SELECT/.test(at.nodeName)) at.closest<HTMLElement>('.sheet')?.focus({ preventScroll: true });
    setFail(null);
    setBusy(true);
    show(plan.map((text) => ({ text })), 0, 'run');
    const first = wait();
    try {
      const answer = await ask(what), t = of(answer);
      await first;
      for (const [i, s] of t.steps.entries()) {
        if (!live()) return;
        if (i) { show(t.steps, i, 'run'); await wait(); }
        if (!live()) return;
        show(t.steps, i, s.ok ? 'ok' : 'bad');
      }
      if (!live()) return;
      if (!t.steps.length) setSteps([]);
      setBusy(false);
      if (t.problem) wrong(t.problem.message, t.problem.field, t.fix); else done(answer, what);
    } catch (e) {
      if (!live()) return;
      setSteps([]);
      setBusy(false);
      wrong(said(e) ?? (e as Error).message, null, null);
    }
  }
  /** The words for a field, while what is wrong with it is still in it. */
  const bad = (field: string, now: unknown): ReactNode => (fail && fail.field === field && fail.was === now ? <><b>{fail.title}.</b> {fail.text}</> : undefined);
  return { steps, fail, busy, run, clear, bad };
}
export type Test = Pick<ReturnType<typeof useTest>, 'steps' | 'fail' | 'busy' | 'bad'>;

/** What a test does. The steps after one that failed never happened, so they go. */
export const Steps = ({ of: { steps, fail } }: { of: Test }) => (!steps.length ? null : (
  <ol className="co-steps" aria-live="polite">
    {steps.filter((s) => !(fail || steps.some((x) => x.state === 'bad')) || s.state !== 'wait').map((s, i) => (
      <li key={i} className={s.state} data-k={`st${i}`}>
        <span>{s.state === 'ok' ? <Icon name="check" label="Done" /> : s.state === 'bad' && <Icon name="close" label="Failed" />}</span>
        <div><b>{s.text}</b>{s.state === 'ok' && s.say && <small>{s.say}</small>}</div>
      </li>
    ))}
  </ol>
));

/** What went wrong and belongs to no field, with what works in its place. */
export const Failed = ({ of: { fail }, fix }: { of: Test; fix?: (works: string) => void }) => (fail && !fail.field ? <Note tone="fail" title={fail.title} actions={fail.fix && fix && <Button onClick={() => fix(fail.fix!)}>Use {fail.fix}</Button>}>{fail.text}</Note> : null);

// ---------- Choices, tags and places ----------

/** One of several, with the arrow keys as in any group of radio buttons. children: rows below them that aren't choices. */
export function Choices<T extends string>({ label, items, value, onChange, children }: { label: string; items: [value: T, title: ReactNode, sub?: ReactNode][]; value: T | null; onChange: (value: T) => void; children?: ReactNode }) {
  const some = items.some(([k]) => k === value), group = { role: 'radiogroup', 'aria-label': label };
  const all = items.map(([k, title, sub], i) => (
    <button key={k} type="button" className="row ad-radio" role="radio" aria-checked={k === value} tabIndex={k === value || (!some && !i) ? 0 : -1} onClick={() => onChange(k)} onKeyDown={arrows}>
      <span className="body"><b>{title}</b>{sub && <small>{sub}</small>}</span><Icon name="check" />
    </button>
  ));
  return children ? <div className="rows"><div {...group}>{all}</div>{children}</div> : <div className="rows" {...group}>{all}</div>;
}

export const Chips = ({ of }: { of: string[] }) => <span className="fi-chips" role="group" aria-label="Tags">{of.map((t) => <span key={t} className="fi-chip">{t}</span>)}</span>;

/** Tags somebody can switch, and the folder that follows from them. byTags: that folder, when nobody chose one. */
export function TagsAndFolder({ tags, folders, folderId, byTags, onTags, onFolder }: { tags: TagView[]; folders: PlaceChoice[]; folderId: string | null; byTags: string | null; onTags: (tags: string[]) => void; onFolder: (id: string) => void }) {
  const on = tags.filter((t) => t.on).map((t) => t.tag);
  return (
    <section className="group">
      <h2>Tags</h2>
      <div className="fi-sws" role="group" aria-label="Tags">
        {tags.map((t) => <button key={t.tag} type="button" className="fi-sw" role="switch" aria-checked={t.on} data-k={t.tag} onClick={() => onTags(t.on ? on.filter((x) => x !== t.tag) : [...on, t.tag])}><Icon name={t.on ? 'check' : 'plus'} /><span>{t.name}</span></button>)}
      </div>
      {folders.length > 0 && (
        <label className="fi-pick"><span>Folder</span><span>
          <select aria-label="Folder" value={folderId ?? ''} onChange={(e) => onFolder(e.target.value)}>
            <option value="">By its tags{byTags && `: ${byTags}`}</option>
            {folders.map((f) => <option key={f.id} value={f.id}>{f.path}</option>)}
          </select><Icon name="updown" />
        </span></label>
      )}
    </section>
  );
}

export const Goes = ({ to, children }: { to: string; children?: ReactNode }) => (
  <div className="fi-goes"><span className="fi-dot"><Icon name="folder" /></span><div><small>It goes to</small><code className="mono" key={to} data-k={to}>{to}</code>{children && <small>{children}</small>}</div></div>
);

/** Where a download is on its way, on one line. */
export const Way = ({ way, at }: { way: string[]; at: number }) => (
  <ol className="fi-mini small" aria-label="Its way">{way.map((p, i) => <li key={i} className={i < at ? 'done' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}><span><Code>{p}</Code></span></li>)}</ol>
);

export const Calm = ({ title, children, low }: { title: string; children: ReactNode; low?: boolean }) => <div className={`ad-calm ${low ? 'fi-calm' : ''}`}><Icon name="checkcircle" /><div><b>{title}</b><p>{children}</p></div></div>;
