import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './controls';
import { tellBy } from '../renew';
import { app, useModal } from './modal';
import { Icon } from './pieces';
import { hold, press, toast, useAloud, useSaid, useWords, type Message, type Words } from './says';

export interface Question {
  title: string;
  text: string;
  /** Says what happens: "Remove", not "OK". */
  ok: string;
  cancel?: string;
  danger?: boolean;
}
type Ask = (question: Question) => Promise<boolean>;

const AskContext = createContext<Ask>(() => Promise.resolve(false));

/** if (await ask({ title, text, ok })) … Only for what can't be taken back. For the rest, do it and offer Undo in a message. */
export const useAsk = () => useContext(AskContext);

export function Talk({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState<{ q: Question; answer: (yes: boolean) => void } | null>(null);
  const said = useSaid(), words = useWords(), aloud = useAloud();

  const ask = useCallback<Ask>((q) => new Promise((resolve) => setAsked((before) => {
    before?.answer(false);
    return { q, answer: resolve };
  })), []);
  useEffect(() => tellBy(toast), []);
  const answer = (yes: boolean) => {
    setAsked(null);
    asked?.answer(yes);
  };

  return (
    <>
      <AskContext value={ask}>{children}</AskContext>
      {asked && createPortal(<Alert {...asked.q} answer={answer} />, app())}
      {words?.at.isConnected && createPortal(<Beside key={words.n} {...words} />, words.at)}
      <p className="unseen" role="status">{aloud}</p>
      <div className="toasts" role="status">{said && <Pill {...said} />}</div>
    </>
  );
}

/** It stays the same pill when other words come, so that only the words and its width change */
function Pill({ n, text, sign, act }: Message) {
  const box = useRef<HTMLDivElement>(null);
  // The pill lets every press through to what lies under it, so it never hears the mouse by itself
  useEffect(() => {
    const on = (e: PointerEvent) => { const r = box.current?.getBoundingClientRect(); if (r && e.pointerType === 'mouse') hold((e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) || box.current!.contains(document.activeElement)); };
    addEventListener('pointermove', on); return () => removeEventListener('pointermove', on);
  }, []);
  return (
    <div className={sign === 'warn' ? 'toast fail' : 'toast'} ref={box}>
      <Icon name={sign} />
      <span key={`t${n}`}>{text}</span>
      {act && <Act key={`b${n}`} says={act.says} />}
    </div>
  );
}

/** Whoever presses in the moment it comes meant what lies under it */
function Act({ says }: { says: string }) {
  const [late, setLate] = useState(true);
  useEffect(() => { const t = setTimeout(() => setLate(false), 300); return () => clearTimeout(t); }, []);
  return <button type="button" style={late ? { pointerEvents: 'none' } : undefined} onFocus={() => hold(true)} onBlur={() => hold(false)} onClick={press}>{says}</button>;
}

function Beside({ text, mood }: Words) {
  const me = useRef<HTMLParagraphElement>(null);
  useEffect(() => { me.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' }); }, []);
  return <p ref={me} className={`at-it ${mood}`} role={mood === 'fail' ? 'alert' : undefined}><Icon name={mood === 'fail' || mood === 'need' ? 'warn' : 'check'} /><span>{text}</span></p>;
}

function Alert({ title, text, ok, cancel = 'Cancel', danger, answer }: Question & { answer: (yes: boolean) => void }) {
  const id = useId(), box = useModal('alert', () => answer(false));
  return (
    <div className="over ask">
      <div className="dim" />
      <div className="alert" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-t`} aria-describedby={`${id}-p`} tabIndex={-1} ref={box}>
        <h2 id={`${id}-t`}>{title}</h2>
        <p id={`${id}-p`}>{text}</p>
        <div>
          <Button onClick={() => answer(false)}>{cancel}</Button>
          <Button main danger={danger} onClick={() => answer(true)}>{ok}</Button>
        </div>
      </div>
    </div>
  );
}
