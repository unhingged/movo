import { useEffect, useLayoutEffect, useRef } from 'react';

/* What sheets and questions share: only the top one can be reached, Tab stays inside, Escape closes it, and focus goes back to where it was. move.ts plays how they come and go. */
const open: HTMLElement[] = [];
const REACH = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]';

export const app = () => document.getElementById('movo')!;

function settle() {
  const page = app().querySelector<HTMLElement>(':scope > .page');
  if (page) page.inert = open.length > 0;
  open.forEach((box, i) => (box.parentElement!.inert = i < open.length - 1));
}

/** box is the dialog itself. Its parent holds it and the dark layer behind it. */
export function useModal(kind: 'sheet' | 'alert', close: () => void) {
  const box = useRef<HTMLDivElement>(null), shut = useRef(close);
  useEffect(() => { shut.current = close; });
  useLayoutEffect(() => {
    const me = box.current!, from = document.activeElement as HTMLElement | null;
    open.push(me);
    settle();
    // A sheet starts in its first field, a question on the button that changes nothing
    (me.querySelector<HTMLElement>('[data-first]') ?? me.querySelector<HTMLElement>(kind === 'alert' ? 'button' : 'input:not([hidden])') ?? me).focus({ preventScroll: true });
    const keys = (e: KeyboardEvent) => {
      if (open.at(-1) !== me) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        shut.current();
      }
      if (e.key !== 'Tab') return;
      // Moved by hand, because Safari's Tab skips buttons and would leave the sheet
      e.preventDefault();
      const all = [...me.querySelectorAll<HTMLElement>(REACH)].filter((x) => x.offsetParent && x.tabIndex >= 0), at = all.indexOf(document.activeElement as HTMLElement);
      all.at(e.shiftKey ? (at < 0 ? -1 : at - 1) : (at + 1) % all.length)?.focus();
    };
    document.addEventListener('keydown', keys);
    return () => {
      document.removeEventListener('keydown', keys);
      open.splice(open.indexOf(me), 1);
      settle();
      if (from?.isConnected) from.focus({ preventScroll: true });
    };
  }, [kind]);
  return box;
}
