import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './controls';
import { app, useModal } from './modal';

interface SheetProps {
  title: string;
  /** Close, Escape and a press beside it all come here. Stop drawing the sheet, and it leaves by itself. */
  onClose: () => void;
  /** near: on a wide window it lies over the page under its button, so that what it changes can be seen changing. */
  size?: 's' | 'm' | 'l' | 'near';
  /** What the sheet is for. Enter in a field presses it too. */
  main?: { label: string; onClick: () => void; busy?: boolean; disabled?: boolean; danger?: boolean };
  /** The other button. "Cancel" when there is a main one, "Done" when there isn't. */
  cancel?: string;
  children: ReactNode;
}

/** One short task on top of the page. Draw it when it is open: {open && <Sheet …/>}. What is in it is a form, so don't put another in. */
export function Sheet({ title, onClose, size = 'm', main, cancel = main ? 'Cancel' : 'Done', children }: SheetProps) {
  const id = useId(), box = useModal('sheet', onClose);
  return createPortal(
    <div className="over">
      <div className="dim" onClick={onClose} />
      <div className={`sheet ${size}`} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} tabIndex={-1} ref={box}>
        <header><h2 id={`${id}-t`}>{title}</h2></header>
        <form className="in" id={id} noValidate onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (!main?.busy && !main?.disabled) main?.onClick(); }}>{children}</form>
        <footer>
          <Button onClick={onClose}>{cancel}</Button>
          {main && <Button main submit={id} busy={main.busy} disabled={main.disabled} danger={main.danger}>{main.label}</Button>}
        </footer>
      </div>
    </div>,
    app(),
  );
}
