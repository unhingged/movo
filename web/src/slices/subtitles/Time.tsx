import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, problem } from '../../api/client';
import type { SaveTiming, SubtitleDone, TimingView, WordSpan } from '../../api/types';
import { Button, Note, Seg, Sheet, useToast } from '../../kit';
import { again, path, spot as fields, useUndo, works } from './api';
import type { OneProps } from './One';
import { End, Ticked } from './pieces';
import { useOpenWindow } from './window';
import { film, seconds } from './words';

const MOST = 60, tenth = (n: number) => Math.round(n * 10) / 10, fits = (d: number) => Math.abs(d) < 0.15, off = (d: number) => `${seconds(d)} ${d > 0 ? 'too late' : 'too early'}`;

/** movo lays the words under other subtitles of the same film that fit, and moves them until both begin together. Without others, only Earlier and Later are left. */
export function Time({ of: t, lang: { language: l }, spot, seen: s, onClose }: OneProps & { onClose: () => void }) {
  const asked = useQuery({ queryKey: ['subtitle-timing', t.titleId, l.code, spot?.season, spot?.episode], queryFn: () => api<TimingView>('GET', path(t.titleId, l.code, '/timing', spot)), staleTime: Infinity, gcTime: 0, retry: false }), v = asked.data, of = v?.against, best = v ? tenth(-v.move) || 0 : 0, drifts = !!v && v.stretch !== 1;
  // by: what somebody moves, in seconds. More than 0 is earlier. It starts where the words are, and then they go to where movo found they belong
  const [by, setBy] = useState(0), [found, setFound] = useState(false), [was, setWas] = useState(false), [far, setFar] = useState(1), open = useOpenWindow(), toast = useToast(), { undo } = useUndo();
  useEffect(() => { if (!of) return; const go = setTimeout(() => { setBy(best); setFound(true); }, 420); return () => clearTimeout(go); }, [v]);
  const stretch = v && found ? v.stretch : 1, now = was ? 0 : by, late = best - now, right = fits(late) && !(drifts && (was || !found)), step = of ? 0.1 : far, move = (n: number) => { setFound(true); setBy(tenth(by + n)); };
  const save = useMutation({ mutationFn: () => api<SubtitleDone>('PUT', path(t.titleId, l.code, '/timing'), { move: -by, stretch, ...fields(spot) } satisfies SaveTiming), onSuccess: async (d) => { await again(); onClose(); toast(of && fits(best - by) ? 'They fit now' : 'The new timing is saved', undo(d.undo)); } });
  const still = useMutation({ mutationFn: () => api<SubtitleDone>('POST', path(t.titleId, l.code, '/timing/still', spot), fields(spot)), onSuccess: async (d) => { await again(); onClose(); toast(`${s.view.boss} gets a message`, undo(d.undo)); } }), wrong = problem(save.error) ?? problem(still.error);
  const main = v ? { label: 'Save the new timing', busy: works(save), disabled: !by && stretch === 1, onClick: () => save.mutate() } : asked.error ? undefined : { label: 'Comparing', busy: true, onClick: () => {} };
  const hand = <span role="group" aria-label="Move the words by hand"><Button disabled={was || by + step > MOST} onClick={() => move(step)}>Earlier</Button><Button disabled={was || by - step < -MOST} onClick={() => move(-step)}>Later</Button></span>;
  return (
    <Sheet title="Out of step" onClose={onClose} main={main}>
      {wrong && <Note tone="fail" title={wrong} />}
      {asked.error ? <Note tone="fail" title={problem(asked.error)} actions={<Button onClick={() => void asked.refetch()}>Try again</Button>} /> : !v ? (
        <><p className="soft rq-lead">This takes a few seconds.</p><Ticked of={[{ text: `Comparing them with other subtitles of this ${film(t.kind)}`, state: 'run' }]} /></>
      ) : of ? (
        <>
          <div className="sb-head"><b>{!best && !drifts && !by ? 'movo finds nothing to move' : right ? 'Now they fit' : drifts && was ? 'They drift apart during the film' : was ? `They came ${off(late)}` : off(late)}</b><p>{`${right ? v.after : now === 0 && (was || !drifts) ? v.before : v.counts[Math.round((-now - v.countsFrom) * 10)] ?? 0} of ${v.lines} lines begin together with the ${of.name} ones.`}</p></div>
          <Lanes view={v} by={now} stretch={was ? 1 : stretch} fit={right} name={l.name} of={of.name} says={right ? `The words begin together with the ${of.name} ones` : `The words come ${off(late)}`} />
          <div className="sb-tune"><Seg label="Compare" items={[['was', 'Before'], ['now', 'After']]} value={was ? 'was' : 'now'} onChange={(k) => setWas(k === 'was')} />{hand}</div>
          <End>Earlier and Later move the words by a tenth of a second.</End>
        </>
      ) : (
        <>
          <div className="sb-head"><b>{by ? `${seconds(by)} ${by > 0 ? 'earlier' : 'later'}` : 'There is nothing to compare with'}</b><p>Watch a scene. When the words come too late, press Earlier. When they come too early, press Later.</p></div>
          <div className="sb-tune"><Seg label="How far" items={[['1', 'A second'], ['0.1', 'A tenth']]} value={String(far)} onChange={(k) => setFar(Number(k))} />{hand}</div>
        </>
      )}
      {v && <div className="acts sb-acts">{s.admin ? <Button onClick={() => open({ on: 'pick', lang: l.code, spot })}>Choose others instead</Button> : <Button busy={works(still)} onClick={() => still.mutate()}>It's still wrong</Button>}</div>}
    </Sheet>
  );
}

function Lanes({ view: v, by, stretch, fit, name, of, says }: { view: TimingView; by: number; stretch: number; fit: boolean; name: string; of: string; says: string }) {
  const wide = v.to - v.from, bars = (all: WordSpan[]) => all.map((x, i) => <i key={i} style={{ left: `${((x.at - v.from) / wide) * 100}%`, width: `${(x.long / wide) * 100}%` }} />);
  // Made for another speed, they drift. On a stretch this short that is the same as one more move
  const drift = ((v.from + v.to) / 2) * (stretch - 1);
  return (
    <div className={`sb-lanes ${fit ? 'fit' : ''}`} role="img" aria-label={says}>
      <span>{of}</span><div><p className="sb-them">{bars(v.others)}</p></div>
      <span>{name}</span><div><p style={{ transform: `translateX(${(((drift - by) / wide) * 100).toFixed(2)}%)` }}>{bars(v.words)}</p></div>
    </div>
  );
}
