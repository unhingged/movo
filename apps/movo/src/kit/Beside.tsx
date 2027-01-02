import { useCallback, useEffect, useRef, useState } from 'react';
import { type StyleProp, type TextStyle } from 'react-native';
import { T } from '../look';
import { aloud, stands } from './talk';

/* What is said right where somebody pressed, and not in the small message (talk.tsx): what went wrong, and the answer to a check. */

/** const [said, put] = useBeside(): a few words that stand there for a moment, such as "movo is up to date", and are read out once. */
export function useBeside(ms = 4000) {
  const [said, set] = useState(''), stop = useRef<ReturnType<typeof setTimeout>>(undefined);
  const put = useCallback((text: string) => { clearTimeout(stop.current); set(text); if (!text) return; aloud(text); stop.current = setTimeout(() => set(''), stands(ms)); }, [ms]);
  useEffect(() => () => clearTimeout(stop.current), []);
  return [said, put] as const;
}

/** A line under the button or the row: what went wrong there. It is read out at once, and stays until somebody presses again. */
export function WrongHere({ wrong, center, style }: { wrong: string | undefined; center?: boolean; style?: StyleProp<TextStyle> }) {
  useEffect(() => { if (wrong) aloud(wrong, true); }, [wrong]);
  return wrong ? <T kind="small" tone="fail" center={center} style={style}>{wrong}</T> : null;
}
