import { useMemo, type ReactNode } from 'react';
import { Tinted, useColours, useDark } from '@/look';
import { glows, tinted, useLit } from '@/phone/find/lit';

/** The cards of a page that a poster lights (Light.tsx) pick up a little of that light. Goes around what stands on the page, with the same title and the same much. */
export function Within({ of: id, much = 0.42, children }: { of: string | null | undefined; much?: number; children: ReactNode }) {
  const c = useColours(), dark = useDark(), k = useLit(id), by = useMemo(() => (k ? { card: tinted(glows(k, dark, much, c.ground)[0], dark) } : null), [k, dark, much, c.ground]);
  return <Tinted by={by}>{children}</Tinted>;
}
