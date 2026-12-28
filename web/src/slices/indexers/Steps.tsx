import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ApiProblem, problem } from '../../api/client';
import type { TestFix, TestResult, TestStep } from '../../api/types';
import { Button, Icon, Note } from '../../kit';
import { follow } from './api';

/** What somebody typed in one of the forms. */
export const BLANK = { key: '', user: '', password: '', code: '', cookie: '', address: '', helper: '', name: '', fields: {} as Record<string, string> };
export type Typed = typeof BLANK;
/** What is in a field, by the name the server has for it: one of movo's own, or one only this site asks for. */
const inside = (typed: Typed, at: string) => (at in BLANK ? typed[at as Exclude<keyof Typed, 'fields'>] : typed.fields[at] ?? '');

/** What went wrong. It belongs to one field while its text is unchanged, otherwise to the whole form. ask: nothing is wrong, the site wants something more. stopped: movo sends nothing any more, to keep the account safe. */
export interface Fail { at: string | null; was: string; title: string; text: string; tone: 'fail' | 'need'; fix: TestFix | null; ask: boolean; stopped: boolean; sent: Typed }

/** A test that shows what it does, one step after another, and what went wrong. */
export function useTest(typed: Typed) {
  const [steps, setSteps] = useState<TestStep[]>([]), [fail, setFail] = useState<Fail | null>(null), [busy, setBusy] = useState(false), off = useRef<AbortController>(undefined);
  useEffect(() => () => off.current?.abort(), []);
  const clear = () => { setSteps([]); setFail(null); };
  const field = (name: string | null) => (name && (name in BLANK || name in typed.fields) ? name : null), was = (at: string | null) => (at ? inside(typed, at) : '');
  async function run(path: `/${string}`, body: unknown): Promise<TestResult | null> {
    const my = (off.current = new AbortController());
    clear();
    setBusy(true);
    try {
      const r = await follow(path, body, (now) => { if (off.current === my) setSteps(now.steps); }, my.signal), p = r.problem;
      if (p) { const at = field(p.field); setFail({ at, was: was(at), title: p.title, text: p.text, tone: p.fix && p.fix.kind !== 'address' || p.code === 'cookie' && !at ? 'need' : 'fail', fix: p.fix, ask: r.asksCode, stopped: p.code === 'locked', sent: typed }); }
      return r;
    } catch (e) {
      if (my.signal.aborted) return null;
      const at = e instanceof ApiProblem ? field(e.field) : null;
      setFail({ at, was: was(at), title: at ? '' : e instanceof ApiProblem ? e.message : problem(e)!, text: at ? (e as ApiProblem).message : '', tone: 'fail', fix: null, ask: false, stopped: false, sent: typed });
      return null;
    } finally {
      if (!my.signal.aborted) setBusy(false);
    }
  }
  /** The words for a field, while what is wrong with it is still in it. */
  const about = (at: string): ReactNode => fail?.at === at && fail.was === inside(typed, at) ? <>{fail.title && <b>{fail.title}. </b>}{fail.text}</> : undefined;
  const bad = (at: string) => (fail?.ask ? undefined : about(at));
  return { steps, fail, busy, run, clear, setFail, about, bad };
}
export type Test = ReturnType<typeof useTest>;

/** What a test did. The steps after one that failed never happened, so they go. */
export const Steps = ({ of: { steps, fail } }: { of: Test }) => (steps.length === 0 ? null : (
  <ol className="co-steps" aria-live="polite">
    {steps.filter((s) => !fail || s.state !== 'wait').map((s, i) => (
      <li key={s.title} className={s.state} data-k={`st${i}`}>
        <span>{s.state === 'ok' ? <Icon name="check" label="Done" /> : s.state === 'bad' && <Icon name="close" label="Failed" />}</span>
        <div><b>{s.title}</b>{s.state === 'ok' && s.text && <small>{s.text}</small>}</div>
      </li>
    ))}
  </ol>
));

/** Under a field: the button that mends what is wrong with it. */
export const Fix = ({ of: t, at, typed, onFix }: { of: Test; at: string; typed: Typed; onFix: (fix: TestFix) => void }) => (
  t.fail?.at === at && t.fail.fix && t.fail.was === inside(typed, at) ? <div className="co-fix"><Button icon={t.fail.fix.kind === 'cookie' ? 'cookie' : 'wand'} onClick={() => onFix(t.fail!.fix!)}>{t.fail.fix.label}</Button></div> : null
);

/** What went wrong and belongs to no field. */
export const Failed = ({ of: { fail }, onFix }: { of: Test; onFix?: (fix: TestFix) => void }) => (
  fail && !fail.at ? <Note tone={fail.tone} title={fail.title} actions={fail.fix && onFix && <Button onClick={() => onFix(fail.fix!)}>{fail.fix.label}</Button>}>{fail.text}</Note> : null
);

/** The form is longer than the sheet, so what went wrong is brought into view, and a wrong field takes the focus. */
export function useReveal(top: RefObject<HTMLElement | null>, { fail }: Test) {
  useEffect(() => {
    if (!fail) return;
    const t = setTimeout(() => {
      const box = top.current?.closest<HTMLElement>('.in'), at = fail.at ? box?.querySelector<HTMLElement>(`[data-at="${fail.at}"] .field`) : box?.querySelector<HTMLElement>('.co-steps ~ .note');
      if (!box || !at) return;
      box.scrollTop += at.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3;
      at.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
    }, 60);
    return () => clearTimeout(t);
  }, [fail, top]);
}

/** Names the field for useReveal. */
export const At = ({ name, children }: { name: string; children: ReactNode }) => <div data-at={name} className="si-at">{children}</div>;

export const Asking = ({ children }: { children: ReactNode }) => <div className="co-wait" role="status"><i />{children}</div>;
