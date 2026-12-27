import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './controls';

/** The place for a step's buttons, at the bottom of the setup guide. The guide gives it. */
export const StepFoot = createContext<HTMLElement | null>(null);

interface StepBodyProps {
  title: string;
  text?: ReactNode;
  /** What doesn't work without it: "Without it, movo can't open titles for you." Stands next to Skip. */
  skip?: string;
  /** For a step that isn't optional, leave it out. Skip only shows while the main button is off. */
  onSkip?: () => void;
  /** Another way on, such as "Restore a backup". */
  other?: { label: string; onClick: () => void };
  /** submit: the id of the form it sends, so Enter works too. */
  main: { label: string; onClick?: () => void; submit?: string; busy?: boolean; disabled?: boolean };
  children?: ReactNode;
}

/** One step of the setup guide: its heading, a sentence, and its buttons at the bottom next to Back. */
export function StepBody({ title, text, skip, onSkip, other, main, children }: StepBodyProps) {
  const foot = useContext(StepFoot), can = onSkip && main.disabled;
  return (
    <>
      <h1>{title}</h1>
      {text && <p className="su-p">{text}</p>}
      {children}
      {foot && createPortal(
        <>
          <span>{can && skip}</span>
          {other && <Button onClick={other.onClick}>{other.label}</Button>}
          {can && <Button onClick={onSkip}>Skip for now</Button>}
          <Button main submit={main.submit} busy={main.busy} disabled={main.disabled} onClick={main.onClick}>{main.label}</Button>
        </>,
        foot,
      )}
    </>
  );
}
