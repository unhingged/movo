import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Flow, Press } from '@/kit';
import { DROID } from '@/kit/Droid';
import { Icon, T, usePad } from '@/look';

/** A part of the page of a title, with the room the drawing gives it. */
export const Section = ({ children }: { children: ReactNode }) => <Flow style={{ marginBottom: usePad() ? 38 : 36 }}>{children}</Flow>;
/** The heading of such a part. onPress: it leads on, and then it has an arrow. aloud: what a screen reader says then. bare: only the words. */
export function H2({ children, aloud, onPress, onNear, bare }: { children: string; aloud?: string; onPress?: () => void; onNear?: () => void; bare?: boolean }) {
  const pad = usePad(), side = pad ? 0 : 4, words = <T kind={pad ? 'name' : 'head'} accessibilityRole="header" style={{ fontSize: 22, lineHeight: 28, letterSpacing: pad ? -0.57 : -0.48 }}>{children}</T>;
  if (bare) return words;
  if (!onPress) return <View style={{ marginHorizontal: side, marginBottom: pad ? 14 : 12 }}>{words}</View>;
  return <Press label={aloud ?? children} round={8} onNear={onNear} onPress={onPress} style={{ alignSelf: 'flex-start', marginHorizontal: side, marginTop: DROID ? -10 : -8, marginBottom: (DROID ? 2 : 4) + (pad ? 2 : 0) }}><View style={{ minHeight: DROID ? 48 : 44, flexDirection: 'row', alignItems: 'center', gap: 3 }}>{words}<View style={{ marginTop: 2 }}><Icon name="next" size={19} tone="label3" bold={2.8} grows /></View></View></Press>;
}
