import { useMemo, useState } from 'react';
import { alone, answered, files as tell, leaveFolder, refile, useAsksOf, useClear, useNext, yes, type Done, type Which } from '@/api/asks';
import { ApiProblem } from '@/api/client';
import { useWaiting } from '@/api/downloads';
import { many } from '@/look';
import { last, ofDownload, ofFiles, which, type Ask, type One } from './model';

/* One question after the other, and one press answers each. The rules are those of web/src/slices/asks/Questions.tsx, without a drawing: the TV draws it its own way (tv/checks.tsx). */

interface State { skip: Which[]; gone: Which[]; apart: string[]; at?: string; back?: Ask; no?: string; more?: string; /** How many were answered here */ n: number; step: number; way: 'yes' | 'skip'; wrong?: { id: string; title: string; text: string } }
const FIRST: State = { skip: [], gone: [], apart: [], n: 0, step: 0, way: 'yes' };
/** What somebody can do with the question on the page. */
export interface Act { yes(): void; is(t: One): void; skip(): void; film(path: string): void; rule(folderId: string, always: boolean): void; no(): void; back(): void; more(): void; out(): void; folder(): void; alone(): void; apart(): void; remove(): void }
export interface Asked { /** The one somebody came for */ id?: string; /** A title whose file is something else */ title?: string; from?: string }
/** up: another question comes. said: what a press did, with the way back while there is one. */
export interface Tells { up?: () => void; done?: () => void; wrong?: () => void; said: (text: string, undo?: () => void) => void; remove: (id: string) => void }

export function useQuestions({ id: come, title: titleId, from }: Asked, on: Tells) {
  const [s, set] = useState(FIRST), put = (p: Partial<State> | ((s: State) => Partial<State>)) => set((now) => ({ ...now, ...(typeof p === 'function' ? p(now) : p) })), up = () => on.up?.();
  const first = s.at ?? (s.n || s.step ? undefined : come), out = useMemo(() => [...s.skip.slice(-250), ...s.gone.slice(-30)].map((x) => x.id), [s.skip, s.gone]);
  const { files, loads } = useNext({ first, without: out, apart: s.apart, loads: true }), waiting = useWaiting(), wrong = useAsksOf(titleId ?? null), [picked, setPicked] = useState<string>(), fixing = !!titleId && !s.n;

  const all = useMemo(() => {
    const hidden = new Set([...s.skip, ...s.gone].map((x) => x.id)), f = (files.data?.of.items ?? []).map(ofFiles), l = (loads.data?.of ?? []).map(ofDownload), open = (from === 'library' ? [...f, ...l] : [...l, ...f]).filter((q) => !hidden.has(q.id));
    return s.back && !open.some((q) => q.id === s.back!.id) ? [s.back, ...open] : open;
  }, [files.data, loads.data, s.skip, s.gone, s.back, from]);
  // What was answered a moment ago is still in the number movo gave
  const late = (load: boolean, without: string[] = []) => [...s.skip, ...s.gone].filter((x) => x.load === load && !without.includes(x.id)).length;
  const loadsLeft = (loads.data?.of.length ?? 0) < 40 ? (loads.data?.of.length ?? 0) - late(true, loads.data?.without) : waiting - s.skip.filter((x) => x.load).length;
  const n = Math.max(all.length, (files.data?.of.questions ?? 0) - late(false, files.data?.without) + loadsLeft), ready = !!files.data && !!loads.data, odd = wrong.data?.map(ofFiles) ?? [];
  const q = fixing ? s.back ?? (odd.length === 1 ? odd[0] : odd.find((x) => x.id === picked)) : all.find((x) => x.id === s.at) ?? (first ? all.find((x) => x.id === first || x.f?.sets.includes(first)) : undefined) ?? all[0];
  const sure = useClear(ready && !fixing && n > 1), clear = useMemo(() => { const hidden = new Set([...s.skip, ...s.gone].map((x) => x.id)); return [...(loads.data?.of ?? []).map(ofDownload).filter((x) => x.clear), ...(sure.data ?? []).map(ofFiles)].filter((x) => !hidden.has(x.id)).slice(0, 200); }, [sure.data, loads.data, s.skip, s.gone]);

  const go = (q: Ask, say: string, run: () => Promise<Done>, way: 'yes' | 'skip', ids: Which[] = [which(q)]) => {
    const mine = new Set(ids.map((x) => x.id));
    on.done?.();
    up();
    put((s) => ({ gone: [...s.gone, ...ids], at: undefined, back: undefined, no: undefined, more: undefined, wrong: undefined, n: s.n + 1, step: s.step + 1, way }));
    run().then((d) => {
      const back = d.undo && (() => {
        up();
        put((s) => ({ gone: s.gone.filter((x) => !mine.has(x.id)), at: q.id, back: q, no: undefined, more: undefined, n: q.f?.was ? 0 : s.n, step: s.step + 1 }));
        void d.undo!().catch((e: Error) => on.said(e.message)).then(answered).then(() => put((s) => (s.back?.id === q.id ? { back: undefined } : {})), () => undefined);
      });
      on.said(d.say ?? say, back || undefined);
    }, (e: Error) => {
      if (e instanceof ApiProblem && e.code === 'answered') { on.said(e.message); return; }
      const i = e.message.search(/\.\s/), [title, text] = i < 0 ? [e.message.replace(/\.$/, ''), ''] : [e.message.slice(0, i), e.message.slice(i + 2)];
      on.wrong?.();
      put((s) => ({ gone: s.gone.filter((x) => !mine.has(x.id)), at: q.id, back: titleId ? undefined : q, n: s.n - 1, step: s.step + 1, wrong: { id: q.id, title: title!, text: text! } }));
    }).finally(() => void answered());
  };
  /** It is this title. One press, and the next question comes. */
  const is = (q: Ask, t: One) => {
    if (q.f?.was) return go(q, `It's ${t.name}`, () => (q.f!.ours ? refile(q.f!.was!, t.id, `It's ${t.name}`) : tell([{ sets: q.f!.sets, titleId: t.id, was: q.f!.was }])), 'yes');
    if (q.f) return go(q, `It's ${t.name}`, () => tell([{ sets: q.f!.sets, titleId: t.id, was: null }]), 'yes');
    const other = t.id !== q.title?.id, on = other && q.c!.asked.id && t.id !== q.c!.asked.id && !q.c!.byHand ? `. movo keeps looking for ${q.c!.asked.name}` : '';
    go(q, `${t.name} goes into the library${on}`, () => yes(q.id, `${t.name} is in the library${on}`, other ? { change: { titleId: t.id } } : {}), 'yes');
  };
  const act: Act = {
    yes: () => q?.title && is(q, q.title), is: (t) => q && is(q, t),
    skip: () => { if (!q) return; up(); put((s) => ({ skip: [...s.skip, which(q)], at: undefined, back: undefined, no: undefined, more: undefined, wrong: undefined, step: s.step + 1, way: 'skip' })); },
    film: (path) => q && go(q, `${q.title!.name} goes into the library`, () => yes(q.id, `${q.title!.name} is in the library`, { change: { film: path } }), 'yes'),
    rule: (folderId, always) => q && go(q, `${q.title!.name} goes into the library`, () => yes(q.id, `${q.title!.name} is in the library`, { always, change: { folderId } }), 'yes'),
    no: () => { up(); if (q) put({ no: q.id, at: q.id, more: undefined }); }, back: () => put({ no: undefined }),
    more: () => q && put((s) => ({ more: s.more === q.id ? undefined : q.id, at: q.id })),
    out: () => q && go(q, q.files > 1 ? `${q.files} files are left out` : `${last(q.file)} is left out`, () => tell([{ sets: q.f!.sets, titleId: null, was: null }]), 'skip'),
    folder: () => { const l = q?.f?.leave; if (l) go(q!, `${l.name} is left out`, () => leaveFolder(l.path), 'skip', all.filter((x) => x.f?.leave?.path === l.path).map(which)); },
    alone: () => q && go(q, q.mode === 'more' ? 'It stays out of the library' : `movo leaves ${q.title?.name ?? 'it'} to ${q.c!.app ?? 'the download app'}`, () => alone(q.id), 'skip'),
    apart: () => { const t = q?.f?.together; if (t) put((s) => ({ apart: [...s.apart, t], at: q.id, more: undefined, step: s.step + 1 })); },
    remove: () => q?.c && on.remove(q.c.id),
  };
  /** The same yes for all of these. */
  const several = (some: Ask[]) => {
    const f = some.filter((x) => x.f), l = some.filter((x) => x.c);
    go(some[0]!, `${many(some.length, 'title')} sorted`, async () => {
      const done: Done[] = f.length ? [await tell(f.map((x) => ({ sets: x.f!.sets, titleId: x.title!.id, was: null })))] : [];
      for (const x of l) done.push(await yes(x.id, ''));
      return { undo: async () => { await Promise.all(done.map((d) => d.undo?.())); }, short: l.length > 0 };
    }, 'yes', some.map(which));
  };
  const shown = q && (q.title ?? q.titles.find((t) => t.id === q.best) ?? q.titles[0]);
  return {
    s, q, n, all, act, several, clear, ready, fixing, odd, pick: setPicked, wrong, lit: !fixing && shown && !shown.none ? shown.id : null, onAgain: () => put((s) => ({ skip: [], step: s.step + 1 })),
    load: { error: files.error ?? loads.error, again: () => { void files.refetch(); void loads.refetch(); } },
  };
}
