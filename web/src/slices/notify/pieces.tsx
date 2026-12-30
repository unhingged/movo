import { useEffect, useRef, type ReactNode } from 'react';
import { Button, copyText, Guide, Icon, useToast, type GuideStep, type IconName } from '../../kit';

/** What is done shrinks to one line, the next one is open, and the rest are only named. */
export interface Stage {
  title: string;
  done: boolean;
  /** What was entered, once it is done. */
  got?: ReactNode;
  again?: string;
  onAgain?: () => void;
  now: Omit<GuideStep, 'title' | 'done' | 'off'>;
  /** The sheet's main button while this one is next. */
  main?: { label: string; onClick: () => void; busy?: boolean; disabled?: boolean };
}

export function Stages({ of: all }: { of: Stage[] }) {
  const at = all.findIndex((s) => !s.done), box = useRef<HTMLDivElement>(null), before = useRef(at);
  // The step that is next stays in sight, however long the list has become, and the cursor goes along
  useEffect(() => {
    if (before.current === at) return;
    before.current = at;
    const step = box.current?.querySelector('.guide')?.children[at] as HTMLElement | undefined;
    if (!step) return;
    step.tabIndex = -1;
    (step.querySelector('input') ?? step).focus({ preventScroll: true });
    step.scrollIntoView({ block: step.offsetHeight > 380 ? 'start' : 'nearest', behavior: document.documentElement.dataset.motion === 'less' || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [at]);
  return (
    <div className="no-guide" ref={box}>
      <Guide steps={all.map((s, i) => (s.done
        ? { title: s.title, done: true, children: (s.got || s.onAgain) && <div className="no-got"><span>{s.got}</span>{s.onAgain && <Button label={s.again ? undefined : `Change: ${s.title}`} onClick={s.onAgain}>{s.again ?? 'Change'}</Button>}</div> }
        : i === at ? { title: s.title, ...s.now } : { title: s.title, off: true }))} />
    </div>
  );
}

export const Out = ({ to, icon = 'open', children }: { to: string; icon?: IconName; children: ReactNode }) => <Button icon={icon} href={to}>{children}</Button>;

export const Apps = () => (
  <div className="acts">
    <Out to="https://apps.apple.com/us/app/ntfy/id1625396347">App Store</Out>
    <Out to="https://play.google.com/store/apps/details?id=io.heckel.ntfy">Google Play</Out>
  </div>
);

/** Browsers let a page read what was copied only over https or on the same computer. Elsewhere there is nothing to press. */
export function Paste({ onText, label }: { onText: (text: string) => void; label?: string }) {
  const toast = useToast();
  if (!navigator.clipboard?.readText) return null;
  return <Button icon="paste" label={label} onClick={() => void navigator.clipboard.readText().then((text) => onText(text.trim()), () => toast('This browser didn\'t allow it. Paste it with the keyboard'))}>Paste</Button>;
}

export function useCopy() {
  const toast = useToast();
  return async (text: string) => toast((await copyText(text)) ? 'Copied' : 'This browser didn\'t copy it. Select it and copy.');
}

/** A notification, as a phone shows it. The buttons are only a picture of what the phone has. */
export const Bubble = ({ title, text, acts }: { title: string; text: string; acts?: string[] }) => (
  <div className="no-demo">
    <div className="no-bubble">
      <span className="no-app" aria-hidden="true">m</span>
      <p><b>{title}</b><span>{text}</span></p>
      <small>now</small>
      {acts && <div>{acts.map((a) => <span key={a}>{a}</span>)}</div>}
    </div>
  </div>
);

/** What movo does by itself, one after the other. */
export const Steps = ({ names, at }: { names: string[]; at: number }) => (
  <ol className="su-steps">
    {names.map((n, i) => <li key={n} className={i < at ? 'done' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}><Icon name={i < at ? 'checkcircle' : i === at ? 'refresh' : 'circle'} /><span>{n}</span></li>)}
  </ol>
);
