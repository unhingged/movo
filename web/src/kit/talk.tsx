import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './controls';
import { tellBy } from '../renew';
import { app, useModal } from './modal';

export interface Question {
  title: string;
  text: string;
  /** Says what happens: "Remove", not "OK". */
  ok: string;
  cancel?: string;
  danger?: boolean;
}
type Ask = (question: Question) => Promise<boolean>;
type Tell = (text: string, undo?: () => void) => void;

const AskContext = createContext<Ask>(() => Promise.resolve(false));
const ToastContext = createContext<Tell>(() => {});

/** if (await ask({ title, text, ok })) … Only for what can't be taken back. For the rest, do it and offer Undo in a toast. */
export const useAsk = () => useContext(AskContext);

/** toast('Declined', () => …): a short message that goes away by itself, with Undo when you give one. Never for an error. */
export const useToast = () => useContext(ToastContext);

export function Talk({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState<{ q: Question; answer: (yes: boolean) => void } | null>(null);
  const [said, setSaid] = useState<{ n: number; text: string; undo?: () => void } | null>(null);
  const n = useRef(0), timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const ask = useCallback<Ask>((q) => new Promise((resolve) => setAsked((before) => {
    before?.answer(false);
    return { q, answer: resolve };
  })), []);
  const toast = useCallback<Tell>((text, undo) => {
    clearTimeout(timer.current);
    setSaid({ n: ++n.current, text, undo });
    timer.current = setTimeout(() => setSaid(null), undo ? 6000 : 3200);
  }, []);
  useEffect(() => tellBy(toast), [toast]);
  const answer = (yes: boolean) => {
    setAsked(null);
    asked?.answer(yes);
  };

  return (
    <>
      <AskContext value={ask}><ToastContext value={toast}>{children}</ToastContext></AskContext>
      {asked && createPortal(<Alert {...asked.q} answer={answer} />, app())}
      <div className="toasts" role="status">
        {/* One without Undo is only to read. It can lie over a row, so a press there goes to the row */}
        {said && (
          <div key={said.n} className="toast" style={said.undo ? undefined : { pointerEvents: 'none' }}>
            <span>{said.text}</span>
            {said.undo && <button type="button" onClick={() => { setSaid(null); said.undo?.(); }}>Undo</button>}
          </div>
        )}
      </div>
    </>
  );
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
