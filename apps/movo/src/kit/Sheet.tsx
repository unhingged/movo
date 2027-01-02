import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View, type LayoutChangeEvent, type ScrollViewProps } from 'react-native';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { DEVICE } from '../api/device';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { OnTop, px, SIZE, T, useCalm, useColours, useLarge, usePad } from '../look';
import { Button } from './Button';

export interface SheetProps {
  title: string;
  /** Says what leaving does: "Cancel" while something was chosen, "Close" when there is nothing to lose */
  cancel?: string;
  /** A round cross at the right instead of the word, for something that is only read. It still says the word */
  cross?: boolean;
  onCancel?: () => void;
  /** The one thing this sheet does. ok says what happens: "Request", "Save" */
  ok?: string;
  onOk?: () => void;
  /** Not yet: something is missing */
  off?: boolean;
  busy?: boolean;
  danger?: boolean;
  children: ReactNode;
}

/**
 * What a sheet shows. The sheet itself is a route in routes/sheet/, which the device brings up from the bottom: router.push('/sheet/…'). On a TV it is a panel on the right,
 * and Menu closes it.
 */
export function Sheet(props: SheetProps) { return <OnTop><Inside {...props} /></OnTop>; }

const ABOVE = 12;
/**
 * Android makes a sheet as high as all that is in it, even higher than the screen, and moves it up for the keyboard only as far as there is room above it. So what scrolls
 * gets the height that is really left, and then it scrolls, and brings the field in use to where it can be seen. An iPhone does this by itself, but only when the sheet
 * changes its height: what comes in later, such as the steps for a site, made it higher than the screen, and then it couldn't be scrolled. So it gets a limit there too.
 */
function useRoom() {
  const [head, setHead] = useState(0), [keys, setKeys] = useState(0), { height } = useWindowDimensions(), { top, bottom } = useSafeAreaInsets();
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const on = Keyboard.addListener('keyboardDidShow', (e) => setKeys(e.endCoordinates.height)), off = Keyboard.addListener('keyboardDidHide', () => setKeys(0));
    return () => { on.remove(); off.remove(); };
  }, []);
  const hold = useRef<ComponentRef<typeof ScrollView>>(null), at = useRef(0), body = useRef<ComponentRef<typeof View>>(null);
  /** Android scrolls to the field before it knows how much room there is, so once more after that */
  const reveal = (room: number) => {
    const field = keys ? TextInput.State.currentlyFocusedInput() : null;
    if (field && body.current) field.measureLayout(body.current, (_x, y, _w, h) => { const last = ABOVE + y + h + 20 - room; if (last > at.current) hold.current?.scrollTo({ y: last, animated: false }); }, () => {});
  };
  const scroll: ScrollViewProps = Platform.OS === 'android' ? {
    // With the keyboard, Android leaves the lowest part of the sheet under it, as high as its own bar
    // It always ends above the keys of the phone, and what scrolls doesn't go on under them
    style: head ? { maxHeight: height - top - head - (keys ? keys + 2 * bottom : bottom), marginBottom: bottom } : undefined, scrollEventThrottle: 32,
    onScroll: (e) => { at.current = e.nativeEvent.contentOffset.y; }, onLayout: (e) => reveal(e.nativeEvent.layout.height),
  } : Platform.OS === 'ios' && !Platform.isPad && head ? { style: { maxHeight: height - (initialWindowMetrics?.insets.top ?? 59) - 10 - head } } : {};
  return { hold, body, scroll, onHead: (e: LayoutChangeEvent) => setHead(e.nativeEvent.layout.height) };
}

/** On a tablet: in the middle of the page, 480 wide, and as high as what is in it. Pressing beside it does what its first button does. */
function Middle({ title, cancel = 'Cancel', cross, close, ok, onOk, off, busy, danger, children }: SheetProps & { close: () => void }) {
  const c = useColours(), large = useLarge(), calm = useCalm(), { top, bottom } = useSafeAreaInsets(), no = cross ? <View style={{ width: SIZE.button }} /> : <Button onPress={close}>{cancel}</Button>, yes = cross ? <Button round icon="close" label={cancel} onPress={close} style={{ alignSelf: 'flex-end' }} /> : ok && <View testID="ok"><Button main danger={danger} busy={busy} disabled={off} onPress={onOk}>{ok}</Button></View>, name = <T kind="strong" center accessibilityRole="header" numberOfLines={large ? undefined : 2}>{title}</T>;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.dim }} accessibilityViewIsModal onAccessibilityEscape={close}>
      <Pressable accessible={false} importantForAccessibility="no" onPress={close} style={{ position: 'absolute', inset: 0 }} />
      <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: top + 14, paddingBottom: bottom + 14, paddingHorizontal: 16 }}>
        <Animated.View entering={calm ? FadeIn.duration(160) : ZoomIn.duration(240).withInitialValues({ transform: [{ scale: 0.96 }] })} style={{ width: '100%', maxWidth: 480, maxHeight: '100%', borderRadius: 34, overflow: 'hidden', backgroundColor: c.ground, boxShadow: '0 24px 70px -12px rgba(8,9,12,.42)' }}>
          {large ? <View style={{ paddingHorizontal: 18, paddingTop: 16, paddingBottom: 6 }}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' }}>{no}{yes}</View><View style={{ marginTop: 10 }}>{name}</View></View>
            : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 6 }}><View style={{ flex: 1, alignItems: 'flex-start' }}>{no}</View><View style={{ flexShrink: 1 }}>{name}</View><View style={{ flex: 1, alignItems: 'flex-end' }}>{yes}</View></View>}
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 14, paddingBottom: 26 }}>{children}</ScrollView>
        </Animated.View>
      </View>
    </KeyboardAvoidingView>
  );
}

function Inside({ title, cancel = 'Cancel', cross, onCancel, ok, onOk, off, busy, danger, children }: SheetProps) {
  const pad = usePad(), router = useRouter(), c = useColours(), large = useLarge(), { bottom } = useSafeAreaInsets(), room = useRoom(), [wide, setWide] = useState({ no: 80, ok: 80, all: 0, name: 0 }), close = onCancel ?? (() => router.back());
  if (DEVICE.tv) return (
    <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end', backgroundColor: 'rgba(6,8,16,.66)' }}>
      <View style={{ width: px(760), backgroundColor: c.card, paddingHorizontal: px(56), paddingTop: px(80) }}>
        <T kind="name" accessibilityRole="header" style={{ marginBottom: px(32) }}>{title}</T>
        <ScrollView showsVerticalScrollIndicator={false}>{children}</ScrollView>
        <View style={{ flexDirection: 'row', gap: px(20), paddingVertical: px(48) }}>{ok && <Button danger={danger} busy={busy} disabled={off} onPress={onOk}>{ok}</Button>}<Button onPress={close}>{cancel}</Button></View>
      </View>
    </View>
  );
  if (pad) return <Middle {...{ title, cancel, cross, close, ok, onOk, off, busy, danger }}>{children}</Middle>;
  // The title stands in the middle of the sheet, and moves aside only as far as a long button needs
  const size = (k: keyof typeof wide) => (e: LayoutChangeEvent) => { const w = Math.ceil(e.nativeEvent.layout.width); setWide((x) => (x[k] === w ? x : { ...x, [k]: w })); };
  const left = 24 + wide.no, right = ok || cross ? 24 + wide.ok : 16, aside = Math.max(0, Math.min((wide.all - wide.name) / 2 - left, wide.all - left - right - wide.name));
  const no = cross ? <View onLayout={size('no')} style={{ width: SIZE.button }} /> : <View onLayout={size('no')}><Button onPress={close}>{cancel}</Button></View>, yes = cross ? <View onLayout={size('ok')}><Button round icon="close" label={cancel} onPress={close} /></View> : ok && <View testID="ok" onLayout={size('ok')}><Button main danger={danger} busy={busy} disabled={off} onPress={onOk}>{ok}</Button></View>, name = <T kind="strong" center={!large} accessibilityRole="header" numberOfLines={large ? undefined : 2}>{title}</T>;
  // The device wants exactly two things in a sheet: what stands at its top, and what scrolls. Its colour comes from the route (phone/look.ts)
  return (
    <>
      <View collapsable={false} onLayout={(e) => { room.onHead(e); size('all')(e); }} style={{ paddingHorizontal: 16, paddingTop: 22, paddingBottom: 6 }}>
        {/* An iPhone draws its own */}
        {Platform.OS === 'android' && <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 8, alignItems: 'center' }}><View style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: c.label3, opacity: 0.6 }} /></View>}
        {large ? (
          <><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' }}>{no}{yes}</View><View pointerEvents="none" style={{ marginTop: 10 }}>{name}</View></>
        ) : (
          <>
            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'space-between' }}>{no}{yes}</View>
            <View pointerEvents="none" style={{ position: 'absolute', left, right, top: 22, height: SIZE.button, justifyContent: 'center' }}><View onLayout={size('name')} style={{ alignSelf: 'flex-start', opacity: wide.name ? 1 : 0, transform: [{ translateX: aside }] }}>{name}</View></View>
          </>
        )}
      </View>
      <ScrollView ref={room.hold} {...room.scroll} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingTop: ABOVE, paddingBottom: Platform.OS === 'ios' ? 4 : 20 }}><View ref={room.body} collapsable={false}>{children}</View></ScrollView>
    </>
  );
}

