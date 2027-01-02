import { useEffect, useRef, useState } from 'react';
import type { TestStep, Trial } from '@/api/types';
import { said } from '@/api/downloads';

export interface TrialFail { field: string | null; title: string; text: string }
const wait = () => new Promise((r) => setTimeout(r, 380)), apart = (m: string): [string, string] => { const i = m.search(/\.\s/); return i < 0 ? [m.replace(/\.$/, ''), ''] : [m.slice(0, i), m.slice(i + 2)]; };

/** Tries something that the server goes through in one go, and shows its steps one after another, so that they can be read. */
export function useTrial<A, T>(ask: (what: A) => Promise<T>, of: (answer: T) => Trial, done: (answer: T) => void) {
  const [steps, setSteps] = useState<TestStep[]>([]), [fail, setFail] = useState<TrialFail | null>(null), [busy, setBusy] = useState(false), turn = useRef(0);
  useEffect(() => () => { turn.current++; }, []);
  const clear = () => { turn.current++; setSteps([]); setFail(null); setBusy(false); };
  /** plan: the steps it will have, as far as the screen knows. */
  async function run(what: A, plan: string[]) {
    const my = ++turn.current, live = () => turn.current === my, show = (all: { text: string; say?: string | null }[], now: number, state: TestStep['state']) => setSteps(all.map((s, i) => ({ title: s.text, text: s.say ?? null, state: i < now ? 'ok' : i > now ? 'wait' : state })));
    setFail(null);
    setBusy(true);
    show(plan.map((text) => ({ text })), 0, 'run');
    const first = wait();
    try {
      const answer = await ask(what), t = of(answer);
      await first;
      for (const [i, s] of t.steps.entries()) {
        if (i && live()) { show(t.steps, i, 'run'); await wait(); }
        if (!live()) return;
        show(t.steps, i, s.ok ? 'ok' : 'bad');
      }
      if (!live()) return;
      if (!t.steps.length) setSteps([]);
      setBusy(false);
      if (t.problem) { const [title, text] = apart(t.problem.message); setFail({ field: t.problem.field, title, text }); } else done(answer);
    } catch (e) {
      if (!live()) return;
      const [title, text] = apart(said(e) ?? (e as Error).message);
      setSteps([]);
      setBusy(false);
      setFail({ field: null, title, text });
    }
  }
  return { steps, fail, busy, run, clear };
}
