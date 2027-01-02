import { useEffect, useState } from 'react';
import { isMovo } from '../api/door';

export type Tell = 'asks' | 'yes' | 'no';
export const SAYS: Record<Tell, string> = { asks: 'Checking', yes: 'Answers', no: 'No answer' };
/** Asks every home of this device whether it answers, without any sign-in. */
export function useAnswers(homes: readonly { base: string }[]) {
  const [all, setAll] = useState<Record<string, Tell>>({}), of = homes.map((h) => h.base).join(' ');
  useEffect(() => {
    const stop = new AbortController();
    for (const base of of.split(' ').filter(Boolean)) void Promise.all([isMovo(base, stop.signal), new Promise((r) => setTimeout(r, 700))]).then(([me]) => { if (!stop.signal.aborted) setAll((a) => ({ ...a, [base]: me ? 'yes' : 'no' })); });
    return () => stop.abort();
  }, [of]);
  return (base: string): Tell => all[base] ?? 'asks';
}
