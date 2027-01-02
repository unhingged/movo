import { useEffect, useRef, useState } from 'react';
import { follow } from '@/api/indexers';
import { ApiProblem, problem } from '@/api/client';
import type { IndexerDraft, SiteView, TestFix, TestResult, TestStep } from '@/api/types';
import { told, type Asked } from './words';

/* The rules of signing in at a site, after web/src/slices/indexers/{SignIn,Steps}.tsx. */

/** What somebody typed. */
export const BLANK = { key: '', user: '', password: '', code: '', address: '', name: '', fields: {} as Record<string, string> };
export type Typed = typeof BLANK;
const inside = (typed: Typed, at: string) => (at in BLANK ? typed[at as Exclude<keyof Typed, 'fields'>] : typed.fields[at] ?? '');

/** What went wrong. It belongs to one field while its text is unchanged, otherwise to the whole form. ask: nothing is wrong, the site wants something more. stopped: movo sends nothing any more, to keep the account safe. */
export interface Fail { at: string | null; was: string; title: string; text: string; tone: 'fail' | 'need'; fix: TestFix | null; ask: boolean; stopped: boolean; sent: Typed }

/** A test that shows what it does, one step after another, and what went wrong. */
export function useTest(typed: Typed) {
  const [steps, setSteps] = useState<TestStep[]>([]), [fail, setFail] = useState<Fail | null>(null), [busy, setBusy] = useState(false), off = useRef<AbortController>(undefined);
  useEffect(() => () => off.current?.abort(), []);
  const clear = () => { setSteps([]); setFail(null); };
  const field = (name: string | null) => (name && ((name in BLANK && name !== 'fields') || name in typed.fields) ? name : null), was = (at: string | null) => (at ? inside(typed, at) : '');
  async function run(path: `/${string}`, body: unknown): Promise<TestResult | null> {
    const my = (off.current = new AbortController());
    clear();
    setBusy(true);
    try {
      const r = await follow(path, body, (now) => { if (off.current === my) setSteps(now.steps); }, my.signal), p = r.problem;
      if (p) { const at = field(p.field); setFail({ at, was: was(at), title: p.title, text: p.text, tone: (p.fix && p.fix.kind !== 'address') || p.field === 'cookie' ? 'need' : 'fail', fix: p.fix, ask: r.asksCode, stopped: p.code === 'locked', sent: typed }); }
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
  const about = (at: string) => (fail?.at === at && fail.was === inside(typed, at) ? [fail.title && `${fail.title}.`, fail.text].filter(Boolean).join(' ') : undefined);
  const bad = (at: string) => (fail?.ask ? undefined : about(at));
  return { steps, fail, busy, run, clear, setFail, about, bad };
}
export type Test = ReturnType<typeof useTest>;

export const digits = (s: string) => s.replace(/\D/g, '');
/** An address somebody typed, or null. */
export function read(s: string): URL | null {
  let t = s.trim();
  if (!t || /\s/.test(t)) return null;
  if (!/^https?:\/\//i.test(t)) t = (/^(localhost|[\d.]+)(:|\/|$)/.test(t) ? 'http://' : 'https://') + t;
  try { return new URL(t); } catch { return null; }
}
/** The address itself, without the last slash that a URL gets. */
export const origin = (s: string) => { const m = /^(https?:\/\/[^/]+)/i.exec(s); return (m?.[1] ?? s).replace('//api.', '//'); };

/** Everything the site needs is there. */
export function filled({ site: s, typed: f, test, code, renew, saved, values }: Asked & { test: Test; code: boolean; renew?: boolean }): boolean {
  if (!renew && !told({ site: s, typed: f, saved, values })) return false;
  if (s.way === 'nothing') return true;
  if (s.way === 'key') return !!f.key.trim();
  if (s.way === 'cookie') return false;
  // A site that wants a code may mean that the password is wrong, so another password can be tried without one
  const sent = test.fail?.sent, other = !!sent && !digits(sent.code) && !digits(f.code) && (f.user !== sent.user || f.password !== sent.password);
  return !test.fail?.stopped && (renew ? digits(f.code).length === 6 : !!f.user.trim() && !!f.password && (!code || other || digits(f.code).length === 6));
}

/** What of it goes to the server. */
export const secrets = (s: SiteView, f: Typed): Partial<IndexerDraft> => ({
  ...(s.way === 'key' ? { key: f.key.trim() } : s.way === 'login' ? { user: f.user.trim(), password: f.password, code: digits(f.code) } : {}),
  ...(Object.keys(f.fields).length ? { fields: f.fields } : {}),
});
