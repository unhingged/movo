import { useEffect, useRef, useState } from 'react';
import { knock } from '../api/client';
import { haptic } from '../look';

/** A button that asks once more. However quickly the answer is a no, it is seen that it was asked. */
export function useTry(then?: (yes: boolean) => void) {
  const [busy, setBusy] = useState(false), here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const go = async () => {
    if (busy) return;
    setBusy(true);
    const [yes] = await Promise.all([knock(), new Promise((r) => setTimeout(r, 900))]);
    if (yes) haptic.done(); else haptic.wrong();
    if (here.current) setBusy(false);
    then?.(yes);
  };
  return { busy, go: () => void go() };
}
