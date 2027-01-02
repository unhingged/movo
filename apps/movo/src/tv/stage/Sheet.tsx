import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition, runOnJS } from 'react-native-reanimated';
import { useCalm } from '@/look';
import { B } from './B';
import { useReading } from './focus';
import { frame, useSheet } from './keep';
import { FOLDS, SOFT } from './move';
import { HIGH, pt, SHEET, WIDE } from './pt';
import { COMES } from './Quiet';
import { Title, W } from './W';

const SHADOW = `inset 0 ${pt(0.5)}px 0 rgba(255,255,255,.16), 0 0 0 ${pt(0.5)}px rgba(255,255,255,.09), 0 ${pt(12)}px ${pt(24)}px ${pt(-6)}px rgba(0,0,0,.5), 0 ${pt(40)}px ${pt(90)}px ${pt(-10)}px rgba(0,0,0,.8)`;

export interface SheetProps { title: string; children: ReactNode; /** The words on the button that closes it. null: it has none */ close?: string | null; /** The button that does what the sheet is for. first: the sheet begins there */ main?: { label: string; onPress: () => void; busy?: boolean; off?: boolean; first?: boolean } | null; /** The sheet begins at the button that closes it, because nothing in it can be pressed */ reads?: boolean; onClose?: () => void; width?: number }
/** A sheet in the middle of the TV. What is in it scrolls when it is long. Open it with openSheet. */
export function Sheet({ title, children, close = 'Close', main, reads, onClose, width = 520 }: SheetProps) {
  const calm = useCalm(), [tall, setTall] = useState(0), [ends, setEnds] = useState(0), [begins, setBegins] = useState(0), list = useRef<ComponentRef<typeof ScrollView>>(null), at = useRef(0), most = 480 - begins - ends, [there, setThere] = useState(false), key = useSheet(), [high, setHigh] = useState(0), [foot, setFoot] = useState<number>(), low = (HIGH + high) / 2 - 28 > HIGH - 30 - 52;
  // The small message stands at the bottom in the middle, and there are the buttons of a tall sheet
  useEffect(() => frame.foot(key, low ? foot : undefined), [key, low, foot]);
  // It grows and shrinks with what is in it, but only once it has come: until then it finds its size
  const grows = calm || !there ? undefined : LinearTransition.duration(FOLDS).easing(SOFT), come = () => setThere(true);
  // What is only read has nothing to choose in it, so the arrows move it
  useReading((way) => { at.current = Math.max(0, Math.min(tall - most, at.current + way * 150)); list.current?.scrollTo({ y: pt(at.current), animated: !calm }); }, !!reads);
  return (
    <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View entering={calm ? COMES : FadeInDown.duration(300).withCallback(() => { 'worklet'; runOnJS(come)(); })} layout={grows} onLayout={(e) => setHigh(e.nativeEvent.layout.height / pt(1))} style={{ width: pt(width), maxHeight: pt(480), borderRadius: pt(30), backgroundColor: SHEET.ground, boxShadow: SHADOW, overflow: 'visible' }}>
        <View onLayout={(e) => setBegins(e.nativeEvent.layout.height / pt(1))} style={{ paddingTop: pt(26), paddingHorizontal: pt(30) }}><Title size={19} high={23} accessibilityRole="header" numberOfLines={2}>{title}</Title></View>
        <ScrollView ref={list} scrollEnabled={tall > most + 1} showsVerticalScrollIndicator={false} snapToAlignment={'item' as never} style={{ flexGrow: 0, maxHeight: pt(most), overflow: tall > most + 1 ? 'hidden' : 'visible', borderRadius: 1 }} onContentSizeChange={(_w, h) => setTall(h / pt(1))} contentContainerStyle={{ paddingTop: pt(18), paddingHorizontal: pt(30), paddingBottom: pt(12) }}>{children}</ScrollView>
        {(close !== null || main) && <Animated.View layout={grows} onLayout={(e) => setEnds(e.nativeEvent.layout.height / pt(1))} style={{ paddingTop: pt(10), paddingHorizontal: pt(30), paddingBottom: pt(28), flexDirection: 'row', justifyContent: 'flex-end', gap: pt(16) }}><View pointerEvents="none" onLayout={(e) => setFoot(pt((WIDE - width) / 2) + e.nativeEvent.layout.x)} />{close !== null && <B first={reads} onPress={onClose ?? (() => frame.shut())}>{close}</B>}{main && <B main first={main.first} busy={main.busy} disabled={main.off} onPress={main.onPress}>{main.label}</B>}</Animated.View>}
      </Animated.View>
    </View>
  );
}
export const openSheet = (draw: () => ReactNode, onShut?: () => void) => frame.open(draw, onShut);

/** if (await question({ title, text, ok })) … Only for what can't be taken back. ok says what happens: "Sign out", not "OK". */
export const question = ({ title, text, ok, cancel = 'Cancel', danger }: { title: string; text: string; ok: string; cancel?: string; danger?: boolean }) => new Promise<boolean>((resolve) => {
  let yes = false;
  frame.open(() => <Question {...{ title, text, ok, cancel, danger }} onYes={() => { yes = true; frame.shut(); }} />, () => resolve(yes));
});
function Question({ title, text, ok, cancel, danger, onYes }: { title: string; text: string; ok: string; cancel: string; danger?: boolean; onYes: () => void }) {
  const calm = useCalm();
  return (
    <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', height: pt(HIGH) }}>
      <Animated.View entering={calm ? COMES : FadeInDown.duration(300)} accessibilityRole="alert" style={{ width: pt(440), borderRadius: pt(30), padding: pt(28), backgroundColor: SHEET.ground, boxShadow: SHADOW }}>
        <W size={19} high={23} weight="700" accessibilityRole="header">{title}</W>
        <W size={14.5} high={19} weight="500" tone="label2" style={{ marginTop: pt(6), marginBottom: pt(20) }}>{text}</W>
        <View style={{ flexDirection: 'row', gap: pt(8) }}><View style={{ flex: 1 }}><B first onPress={() => frame.shut()}>{cancel}</B></View><View style={{ flex: 1 }}><B main danger={danger} onPress={onYes}>{ok}</B></View></View>
      </Animated.View>
    </View>
  );
}
