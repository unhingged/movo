import { useMutation, useQuery } from '@tanstack/react-query';
import { Suspense, useState, type CSSProperties, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { api, problem, queries } from '../../api/client';
import { useMe } from '../../api/me';
import type { PosterView, SetupView } from '../../api/types';
import { Button, Empty, Icon, Load, Note, Poster, Slot, StepBody, useTitle, Waiting } from '../../kit';
import { hasSlot } from '../../kit/Slot';
import { StepFoot } from '../../kit/StepBody';
import { setupSteps } from '../../slices';
import { useDoor, useSetup } from './api';
import { OwnerCode } from './OwnerCode';
import { MakeOwner } from './OwnerStep';
import { Ready } from './Ready';
import './people.css';

export default function Setup() {
  const me = useMe().data!, person = me.person, setup = useSetup();
  useTitle('Set up movo');
  if (me.setupDone) return <Alone><Empty icon="lock" title="movo is already set up" action={<Button main to="/signin">Sign in</Button>}>This page only works once. Sign in to use movo, or to change its settings as the owner.</Empty></Alone>;
  if (person && person.role !== 'owner') return <Early name={person.name} />;
  return <Load of={setup}>{(s) => (person ? <Guide from={s} /> : s.hasOwner ? <Started /> : <Fresh needsCode={s.needsCode} />)}</Load>;
}

export const Alone = ({ children }: { children: ReactNode }) => <main className="su-one"><div className="brand">movo</div>{children}</main>;

/** Somebody made the owner's account already, on this computer or another one. */
function Started() {
  const door = useDoor();
  return <Alone><Load of={door}>{(d) => <Empty icon="lock" title={`${d.owner ?? 'Somebody'} started setting up movo`} action={<Button main to="/signin">Sign in</Button>}>Sign in with that account to carry on where it stopped.</Empty>}</Load></Alone>;
}

/** An invite works before the guide is through, so somebody can be here early. */
function Early({ name }: { name: string }) {
  const out = useMutation({ mutationFn: () => api('DELETE', '/session'), onSuccess: () => queries.invalidateQueries({ queryKey: ['me'] }) }), door = useDoor().data;
  return (
    <Alone>
      <Empty icon="clock" title="movo isn't ready yet" action={<Button icon="signout" busy={out.isPending} onClick={() => out.mutate()}>Sign out</Button>}>You have an account, {name}. {door?.owner ?? 'The owner'} is still setting things up. This page opens movo by itself when that's done.</Empty>
      {problem(out.error) && <Note tone="fail" title={problem(out.error)} />}
    </Alone>
  );
}

export function Welcome({ onStart, onRestore, note, start = 'Get started', busy }: { onStart: () => void; onRestore?: () => void; note?: ReactNode; start?: string; busy?: boolean }) {
  return (
    <StepBody title="Set up movo" text="You choose your folders, say what good quality is, and connect the programs that download and play. You can stop at any step and come back later." main={{ label: start, busy, onClick: onStart }} other={onRestore && hasSlot('setup-restore') ? { label: 'Restore a backup', onClick: onRestore } : undefined}>
      {note}
    </StepBody>
  );
}

/** Before there is an owner: the welcome, and the owner's account. */
function Fresh({ needsCode }: { needsCode: boolean }) {
  // After "Try again" for the data folder, the guide goes on
  const from = useLocation().state as { at?: number; restore?: boolean } | null, [at, setAt] = useState(from?.at ?? 0), [code, setCode] = useState(''), [restore, setRestore] = useState(!!from?.restore);
  if (restore) return <Restore code={needsCode ? code : undefined} onCode={setCode} onBack={() => setRestore(false)} />;
  return (
    <Frame at={at} far={at} go={setAt}>
      {at === 0 ? <Welcome onStart={() => setAt(1)} onRestore={() => setRestore(true)} /> : <><Of at={1} /><MakeOwner needsCode={needsCode} known={code} /></>}
    </Frame>
  );
}

/** Notify brings the backups. code is '' until somebody typed it, and missing when nobody has to. */
function Restore({ code, onCode, onBack }: { code?: string; onCode?: (code: string) => void; onBack: () => void }) {
  // Once everything is back, so is every step
  const [busy, setBusy] = useState(false), [wide, setWide] = useState(false), [done, setDone] = useState(false), at = useSteps().steps.length + 1, now = done ? at : 0;
  return (
    <Frame at={now} far={now} shut wide={wide} wall={done ? <Popular /> : undefined} back={busy || done ? null : onBack} step={code === '' ? 'code' : 'restore'}>
      {code === '' ? <OwnerCode onCode={onCode!} /> : <Slot name="setup-restore" code={code} onBack={onBack} onBusy={(busy: boolean, wide = busy) => { setBusy(busy); setWide(wide); }} onDone={() => setDone(true)} />}
    </Frame>
  );
}

/** After a restore nobody is signed in yet, and a stranger doesn't get to see what the household has. So the wall shows what is popular, as beside the sign-in. */
function Popular() {
  const wall = useQuery({ queryKey: ['door'], queryFn: () => api<PosterView[]>('GET', '/art/door'), retry: false, refetchInterval: (q) => (q.state.data?.length ? false : 3000) }).data ?? [];
  return Array.from({ length: 30 }, (_, i) => {
    const n = wall.findIndex((_, n) => (n * 7 + 3) % 30 === i), p = wall[n];
    return <span key={i} data-k={`w${i}`} style={{ '--n': p ? -n : 9 } as CSSProperties}>{p && <Poster id={p.id} title={p.name} quiet none={!p.hasPoster} />}</span>;
  });
}

function Guide({ from }: { from: SetupView }) {
  const { steps, sure } = useSteps(), all = setupSteps(), ids = ['welcome', ...steps.map((s) => s.id), 'done'];
  // The parts never change while the app is open, so these hooks always run in the same order
  const have = all.map((s) => s.useDone()), done = (id: string) => !!have[all.findIndex((s) => s.id === id)];
  const [place, setPlace] = useState(from.at), [most, setMost] = useState(from.far), [skipped, setSkipped] = useState(from.skipped), [hello, setHello] = useState(!!from.at && from.at !== 'welcome'), [restore, setRestore] = useState(false);
  // One after the other, or an older place could arrive last and stay
  const keep = useMutation({ scope: { id: 'setup place' }, mutationFn: (now: { at: string; far: string; skipped: string[] }) => api('PUT', '/setup/place', now) });
  // The account is made, so a new guide starts behind it
  const at = ids.includes(place ?? '') ? ids.indexOf(place!) : 2, far = Math.max(at, ids.indexOf(most ?? '')), step = steps[at - 1];
  const go = (to: number, left = skipped) => {
    const now = { at: ids[to]!, far: ids[Math.max(far, to)]!, skipped: left };
    setHello(false);
    setPlace(now.at);
    setMost(now.far);
    setSkipped(left);
    keep.mutate(now);
  };
  if (restore) return <Restore onBack={() => setRestore(false)} />;
  return (
    <Frame at={at} far={far} later={(id) => skipped.includes(id) && !done(id)} go={go} wide={step?.id === 'library'}>
      {!sure ? <Waiting /> : (
        <>
          {hello && <Note tone="run" title="Welcome back">{`You stopped at ${step?.title ?? 'Ready'}. Everything before it is saved.`}</Note>}
          {keep.error && <Note tone="need" title="movo couldn't note where you are">{problem(keep.error)}</Note>}
          {at > 0 && <Of at={at} />}
          {at === 0 ? <Welcome onStart={() => go(1)} onRestore={() => setRestore(true)} /> : step ? (
            <Suspense fallback={<Waiting />}><step.Body key={step.id} onDone={() => go(at + 1, skipped.filter((s) => s !== step.id))} onSkip={() => go(at + 1, [...new Set([...skipped, step.id])])} /></Suspense>
          ) : <Ready done={done} go={(id) => go(ids.indexOf(id))} />}
        </>
      )}
    </Frame>
  );
}

/** The steps this movo needs. sure: every part has said whether its own is one of them. */
function useSteps() {
  const all = setupSteps().map((step) => ({ step, shown: step.useShown ? step.useShown() : true }));
  return { steps: all.filter((s) => s.shown).map((s) => s.step), sure: all.every((s) => s.shown !== undefined) };
}

const Of = ({ at }: { at: number }) => <p className="su-of">{`Step ${at} of ${useSteps().steps.length + 1}`}</p>;

interface FrameProps {
  at: number;
  /** The furthest step so far. */
  far: number;
  /** Whether somebody left this step for later. */
  later?: (id: string) => boolean;
  go?: (to: number) => void;
  /** Another way back than one step. Null: none. */
  back?: (() => void) | null;
  /** No step can be opened now. */
  shut?: boolean;
  /** More room for the wall. */
  wide?: boolean;
  /** Another wall than the household's own titles. */
  wall?: ReactNode;
  step?: string;
  children: ReactNode;
}

export function Frame({ at, far, later, go, back = at > 0 ? () => go?.(at - 1) : undefined, shut, wide, wall, step, children }: FrameProps) {
  const [foot, setFoot] = useState<HTMLElement | null>(null), steps = [{ id: 'welcome', title: 'Welcome' }, ...useSteps().steps, { id: 'done', title: 'Ready' }];
  return (
    <div className={wide ? 'su wide-wall' : 'su'}>
      <nav className="su-rail" aria-label="Steps">
        <div className="brand">movo</div>
        <ol>
          {steps.map(({ id, title }, i) => {
            const mark = i === at ? 'now' : later?.(id) ? 'skip' : i < far ? 'done' : '';
            return (
              <li key={id}>
                <button type="button" className={mark} disabled={i > far || shut} aria-current={i === at ? 'step' : undefined} onClick={() => go?.(i)}>
                  <Icon name={mark === 'done' ? 'checkcircle' : mark === 'skip' ? 'minus' : 'circle'} />
                  <span>{title}{mark === 'done' && <span role="img" aria-label="done" />}{mark === 'skip' && <small>Later</small>}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
      <main className="su-mid">
        <div className="su-in" key={step ?? at} data-k={step ? `re-${step}` : steps[at]?.id}><StepFoot value={foot}>{children}</StepFoot></div>
        <footer>
          {back && <Button onClick={back}>Back</Button>}
          <div className="su-foot" ref={setFoot} />
        </footer>
      </main>
      <div className="su-wall" aria-hidden="true">
        {wall ?? <Slot name="setup-wall" />}
        {Array.from({ length: 30 }, (_, i) => <span key={i} data-k={`w${i}`} className="su-none" />)}
      </div>
    </div>
  );
}
