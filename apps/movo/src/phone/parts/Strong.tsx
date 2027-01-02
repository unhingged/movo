import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { Icon, SIZE, T, useCalm, useColours } from '@/look';

/* What movo refuses too (server/Movo.People/Words.cs), so somebody knows while they type */
const USUAL = /^(?:(?:my|the)?(?:password|passw0rd|jelszo|jelszó|qwert[a-z]*|asdf[a-z]*|letmein|welcome|iloveyou|admin|movo|abc|abcd)+[\d\W_]*|\d{1,11}|(.)\1+)$/i;
const plain = (s: string) => s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Why a new password won't do: 'short', a sentence, or null when it is fine. */
export const weak = (password: string, name = '', least = 8): string | null => (password.length < least ? 'short' : USUAL.test(password) ? 'This is one of the first that people try. Pick another.' : plain(name).length > 2 && plain(password).includes(plain(name)) ? 'Leave your name out of it.' : null);

/** Under the field for a new password: a line that fills, and what is still missing. */
export function Strong({ password, name, least = 8 }: { password: string; name?: string; least?: number }) {
  const c = useColours(), calm = useCalm(), why = weak(password, name, least), easy = !!why && why !== 'short', full = Math.min(1, password.length / least), at = useRef(new Animated.Value(full)).current, ink = easy ? 'need' : why ? 'label2' : 'ready';
  useEffect(() => { Animated.timing(at, { toValue: full, duration: calm ? 0 : 180, useNativeDriver: true }).start(); }, [full]);
  const words = easy ? why : !why ? 'Long enough' : password ? `${least - password.length} more to go` : `At least ${least} characters. A short sentence is easy to remember.`;
  return (
    <View style={{ marginTop: -6, marginBottom: 16 }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: 5, borderRadius: 3, overflow: 'hidden', backgroundColor: c.fill2 }}><Animated.View style={{ height: 5, borderRadius: 3, backgroundColor: c[ink], transformOrigin: 'left', transform: [{ scaleX: at }] }} /></View>
      <View accessible accessibilityLiveRegion="polite" accessibilityLabel={words} style={{ flexDirection: 'row', gap: 6, marginTop: 7 }}>
        {(easy || !why) && <View style={{ paddingTop: 2 }}><Icon name={easy ? 'warn' : 'check'} size={SIZE.iconSmall} color={c[ink]} bold={2.6} grows /></View>}
        <T kind={easy || !why ? 'smallStrong' : 'small'} style={{ flex: 1, color: c[ink] }}>{words}</T>
      </View>
    </View>
  );
}
