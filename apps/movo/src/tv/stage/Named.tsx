import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SIDE } from './pt';
import { Heading, under, type useAbove } from './Shelf';
import { COVER } from './sizes';
import { useWithin } from './Step';

/** The name over a wall of covers. It is the one of a row, and makes room for the chosen cover right under it as that one does. */
export const WallName = ({ of, children }: { of: ReturnType<typeof useAbove>; children: string }) => <View accessibilityLiveRegion="polite" style={{ marginHorizontal: -SIDE }}><Heading of={of} by={COVER.up}>{children}</Heading></View>;
/** The line of covers right under it: the name comes back when the focus leaves it. What is chosen in it says so itself, with `under`. Without a name it is only a view. */
export function UnderName({ of, children }: { of?: ReturnType<typeof useAbove>; children: ReactNode }) {
  const { onFocus, onBlur } = useWithin((on) => { if (of && !on) under(of, null, 0); });
  return <View onFocus={onFocus} onBlur={onBlur}>{children}</View>;
}
