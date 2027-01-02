import { useRef, useSyncExternalStore } from 'react';
import { Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { COLOURS, T, useCalm, useDark, veil } from '../look';
import { Press } from './Press';

/* The question before something that can't be taken back, as an Android phone shows it in the drawing. An iPhone asks with its own alert. ask() in talk.tsx opens it. */

export interface Asked { title: string; text: string; ok: string; cancel: string; danger?: boolean; answer: (yes: boolean) => void }
let now: Asked | null = null;
const ears = new Set<() => void>(), set = (q: Asked | null) => { now = q; ears.forEach((f) => f()); };
/** One at a time: whoever still waits for an answer gets a no. */
export const put = (q: Asked) => { now?.answer(false); set(q); };
const say = (yes: boolean) => { const q = now; set(null); q?.answer(yes); };

/** Where the question appears. Once, beside the toasts. */
export function Question() {
  const q = useSyncExternalStore((f) => { ears.add(f); return () => ears.delete(f); }, () => now), last = useRef<Asked | null>(null), dark = useDark(), calm = useCalm(), { width, height } = useWindowDimensions();
  if (q) last.current = q;
  const is = last.current, c = COLOURS[dark ? 'darkSheet' : 'light'];
  if (!is) return null;
  const word = (text: string, ink: string, yes: boolean) => (
    <View testID={yes ? 'yes' : 'no'}><Press label={text} round={24} onPress={() => say(yes)}>{({ pressed }) => <View style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 24, backgroundColor: pressed ? veil(ink, 0.1) : undefined }}><T kind="strong" style={{ color: ink }}>{text}</T></View>}</Press></View>
  );
  return (
    <Modal visible={!!q} transparent statusBarTranslucent navigationBarTranslucent animationType={calm ? 'none' : 'fade'} onRequestClose={() => say(false)}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: dark ? 'rgba(0,0,0,.56)' : 'rgba(10,11,14,.34)' }}>
        {/* Beside it means no, and a screen reader has Cancel for that */}
        <Pressable accessible={false} importantForAccessibility="no" focusable={false} onPress={() => say(false)} style={{ position: 'absolute', inset: 0 }} />
        <View accessibilityViewIsModal style={{ width: Math.min(340, width - 48), maxHeight: height - 120, borderRadius: 28, padding: 24, backgroundColor: dark ? c.ground : c.raise, elevation: 12 }}>
          <ScrollView style={{ flexGrow: 0 }} alwaysBounceVertical={false}>
            <T kind="strong" accessibilityRole="header" style={{ fontWeight: '700', color: c.label }}>{is.title}</T>
            <T style={{ color: c.label2, marginTop: 6 }}>{is.text}</T>
          </ScrollView>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 4, marginTop: 20 }}>{word(is.cancel, c.label, false)}{word(is.ok, is.danger ? c.fail : c.label, true)}</View>
        </View>
      </View>
    </Modal>
  );
}
