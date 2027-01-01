import { useEffect, useRef, useState } from 'react';
import { Button } from './controls';
import { here, murmur, pressed } from './says';
import { copyText } from './text';

/** done is true for two seconds after it worked, for a button that says "Copied". Give copy() what is copied, or what gets it first. */
export function useCopy() {
  const [done, setDone] = useState(false), [busy, setBusy] = useState(false), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async (text: string | (() => Promise<string>)) => {
    const at = pressed();
    try {
      if (typeof text !== 'string') { setBusy(true); text = await text(); }
      if (!await copyText(text)) return here('This browser didn\'t copy it. Select it and copy.', 'need', at);
      setDone(true); murmur('Copied'); clearTimeout(timer.current); timer.current = setTimeout(() => setDone(false), 2000);
    } catch (e) { here((e as Error).message, 'fail', at); } finally { setBusy(false); }
  };
  return { done, busy, copy };
}

/** Copies, and says so itself. label is its full name for a screen reader, when it only says "Copy". */
export function Copy({ text, children = 'Copy', label, main }: { text: string | (() => Promise<string>); children?: string; label?: string; main?: boolean }) {
  const { done, busy, copy } = useCopy();
  return (
    <Button main={main} busy={busy} icon={done ? 'check' : 'copy'} className={`${children === 'Copy' ? 'cp' : ''} ${done ? 'did' : ''}`} label={done ? undefined : label} onClick={(e) => {
      e.currentTarget.style.minWidth = `${e.currentTarget.offsetWidth}px`; // "Copied" is shorter than most, and the button shouldn't jump
      void copy(text);
    }}>{done ? 'Copied' : children}</Button>
  );
}
