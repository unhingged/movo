import { Camera } from 'expo-camera';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Faced } from '../../faces/regulars';
import { queries } from '../../api/client';
import { door } from '../../api/door';
import { session } from '../../api/session';
import { Button, Face, Press } from '../../kit';
import { useFills } from '../../kit/fills';
import { CORNER, Icon, T, useColours, useLarge, useWide, veil, type IconName, type Tone } from '../../look';
import { Name } from '../../opening/Name';
import { useBesideCovers } from './Covers';

interface DoorProps {
  /** A sign over the title, or the face of somebody, or anything else */
  sign?: IconName; tone?: Tone; face?: Faced; above?: ReactNode;
  title: string; text?: string; children?: ReactNode;
  /** Words that lead somewhere else (Aside). On a phone they stand under the fields, on a tablet under the buttons */
  links?: ReactNode;
  /** The main button. It stays over the keyboard */
  foot?: ReactNode;
  /** What stands under it. The keyboard covers it while somebody types */
  more?: ReactNode;
  /** children ends with a group of rows, and that brings more room under it than a field */
  rows?: boolean;
}

/** A page at the door: one question, and its answer at the bottom. The covers behind it, or beside it on a tablet, are not its own (Covers.tsx). */
export function Door(p: DoorProps) { useFills(); return useBesideCovers() ? <Right {...p} /> : <Step {...p} />; }

function Head({ sign, tone, face, above, title, text }: DoorProps) {
  return (
    <>
      {above}
      {face && <View style={{ marginBottom: 18 }}><Face of={face} size={76} /></View>}
      {sign && <Sign icon={sign} tone={tone} />}
      <Title>{title}</Title>
      {text !== undefined && <T tone="label2" accessibilityLiveRegion="polite" style={{ marginTop: 8, /* Still asked for: it keeps the room for two lines */ minHeight: text ? undefined : 44 }}>{whole(text)}</T>}
    </>
  );
}

function Step(p: DoorProps) {
  const { children, links, foot, more } = p, /* With very large text the words need the room, and what stands under the main button goes along with them */ large = useLarge(), c = useColours(), { top } = useSafeAreaInsets(), end = useEnd(), wide = useWide(), [under, setUnder] = useState(0), middle = { width: '100%', maxWidth: wide ? 520 : undefined, alignSelf: 'center', paddingHorizontal: 20 } as const, low = large ? undefined : more;
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={12 - end - (foot && low ? under : 0)} style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={{ flexGrow: 1, paddingTop: top + 54, paddingBottom: 26, ...middle }}>
        <Head {...p} />
        <View style={{ marginTop: 22 }}>{children}{links}</View>
        {large && more && <View style={{ gap: 10, marginTop: 10 }}>{more}</View>}
      </ScrollView>
      {/* The covers end before it. Over the keyboard it stands higher, and there they would show between the buttons */}
      <View style={{ backgroundColor: foot || low ? c.ground : undefined, paddingBottom: end }}>
        <LinearGradient pointerEvents="none" colors={[veil(c.ground, 0), c.ground]} style={{ position: 'absolute', left: 0, right: 0, top: -22, height: 22 }} />
        <View style={middle}>
          {foot}
          {low && <View onLayout={(e) => setUnder(e.nativeEvent.layout.height)} style={{ gap: 10, paddingTop: foot ? 10 : 0 }}>{low}</View>}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

/** Beside the covers of a tablet: one short form in the middle, with its buttons right under it, as in a browser. Over the keyboard it goes to the middle of what stays free, and as far up as the main button needs. */
function Right(p: DoorProps) {
  const { children, links, foot, more, rows } = p, { top } = useSafeAreaInsets(), { width, height } = useWindowDimensions(), [keys, rested] = useKeys(), at = useRef<ComponentRef<typeof ScrollView>>(null), to = useRef(0), free = useRef(height), /* Lying down there is no room to spare over a keyboard */ room = keys && width > height ? top + 2 : top + 54;
  // Every time something has its new place, because the page makes room for the keyboard only after it came
  const settle = () => { if (keys) at.current?.scrollTo({ y: Math.max(0, room + to.current + 66 - free.current), animated: true }); };
  useEffect(settle, [keys, rested]);
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView ref={at} onLayout={(e) => { free.current = e.nativeEvent.layout.height; settle(); }} onContentSizeChange={settle} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" alwaysBounceVertical={false} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never" contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: room, paddingHorizontal: 28 }}>
        <View style={{ width: '100%', maxWidth: 408 }}>
          <Brand />
          <Head {...p} />
          {children && <View style={{ marginTop: 24 }}>{children}</View>}
          <View onLayout={(e) => { to.current = e.nativeEvent.layout.y; settle(); }} style={{ gap: 10, marginTop: !children ? 24 : rows ? -8 : 4 }}>{foot}{more}{links}</View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
/** How much of the screen the keyboard takes, and how often it has come to rest. While it moves, iOS lets no page scroll. One that floats takes nothing. */
function useKeys(): [high: number, rested: number] {
  const [is, set] = useState({ high: Keyboard.metrics()?.height ?? 0, rested: 0 });
  useEffect(() => {
    const ios = Platform.OS === 'ios', all = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => set((was) => ({ ...was, high: e.endCoordinates.height }))),
      Keyboard.addListener('keyboardDidShow', () => set((was) => ({ ...was, rested: was.rested + 1 }))),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => set((was) => ({ ...was, high: 0 }))),
    ];
    return () => all.forEach((x) => x.remove());
  }, []);
  return [is.high, is.rested];
}
export const Brand = () => <View style={{ alignSelf: 'flex-start', marginBottom: 18 }}><Name high={29} /></View>;
/** So that no line ends in the middle of it */
const whole = (s: string) => s.replace(/Wi-Fi/g, 'Wi\u2060-\u2060Fi');
/** From the last button to the edge of the screen. */
export const useEnd = () => Math.max(useSafeAreaInsets().bottom + 4, 20);

/** A page with covers above and words below. under: how much the words take, as drawn. With larger text they take more: then the covers get smaller, or go, and the page scrolls. */
export function Low({ under, wide = 520, covers, low, children }: { under: number; wide?: number; covers: (high: number) => ReactNode; /** Instead of them, when there is no room above the words */ low?: ReactNode; children: ReactNode }) {
  const end = useEnd(), { top } = useSafeAreaInsets(), { height, fontScale } = useWindowDimensions(), [block, setBlock] = useState(0), high = height - (fontScale > 1.05 ? Math.max(under, block + end + 6) : under);
  return (
    <View style={{ flex: 1 }}>
      {high > 190 ? covers(high) : low}
      <ScrollView alwaysBounceVertical={false} contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', alignItems: 'center', paddingTop: top + 12, paddingHorizontal: 20, paddingBottom: end }}>
        <View onLayout={(e) => setBlock(e.nativeEvent.layout.height)} style={{ width: '100%', maxWidth: wide }}>{children}</View>
      </ScrollView>
    </View>
  );
}

export function Title({ children, center }: { children: string; center?: boolean }) {
  return <T kind="title" center={center} lineBreakStrategyIOS="push-out" style={{ ...(useBesideCovers() ? { fontSize: 32, lineHeight: 37, letterSpacing: -1 } : { fontSize: 29, lineHeight: 35, letterSpacing: -0.9 }), /* An iPhone sets movo's letters high in their line */ top: Platform.OS === 'ios' ? 3 : 0 }}>{whole(children)}</T>;
}

export function Sign({ icon, tone }: { icon: IconName; tone?: Tone }) {
  const c = useColours();
  return <View style={{ width: 68, height: 68, borderRadius: CORNER.sign(68, 20), alignItems: 'center', justifyContent: 'center', marginBottom: 20, backgroundColor: c.card }}><Icon name={icon} size={32} color={tone && tone !== 'off' ? c[tone] : c.label} /></View>;
}

/** Words that lead somewhere else: "Forgot the password". On a phone under a field, or later, under a group. On a tablet in the middle, under the buttons. strong: a button, for what helps most right now. */
export function Aside({ children, onPress, late, strong }: { children: string; onPress: () => void; late?: boolean; strong?: boolean }) {
  const c = useColours(), beside = useBesideCovers();
  if (strong) return <Button onPress={onPress} wide={beside}>{children}</Button>;
  return (
    <Press label={children} onPress={onPress} round={22} style={beside ? { alignSelf: 'center' } : { alignSelf: 'flex-start', marginLeft: -15, marginTop: late ? -2 : -8 }}>
      {({ pressed }) => <View style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 99, backgroundColor: pressed ? c.fill : 'transparent' }}><T kind={beside ? 'strong' : 'smallStrong'}>{children}</T></View>}
    </Press>
  );
}

/** What somebody came for goes along from page to page: signing in, or an invite. */
export type Kind = 'sign' | 'invite';
export type Page = 'find' | 'type' | 'allow' | 'sign-in' | 'ways' | 'forgot' | 'name' | 'pass' | 'jellyfin' | 'code' | 'new';
/** What this movo can do is asked before the page that needs it comes, for a moment at most. So its words don't grow while somebody reads them. */
const known = () => { const { base } = session(); return base ? Promise.race([queries.prefetchQuery({ queryKey: ['session', base], queryFn: door, retry: false }), new Promise((r) => setTimeout(r, 400))]) : null; };
let going = false;
const go = async (page: Page, then: () => void) => { if (going) return; if (page === 'sign-in' || page === 'forgot') { going = true; await known(); going = false; } then(); };

export const useDoor = () => {
  const router = useRouter(), at = (name: Page, kind: Kind, more: Record<string, string>) => ({ pathname: `/door/${name}`, params: { kind, ...more } }) as const;
  return {
    router,
    to: (name: Page, kind: Kind = 'sign', more: Record<string, string> = {}) => void go(name, () => router.push(at(name, kind, more))),
    instead: (name: Page, kind: Kind = 'sign', more: Record<string, string> = {}) => void go(name, () => router.replace(at(name, kind, more))),
    hello: (invite: string) => router.push({ pathname: '/door/hello', params: { invite } }),
    /** The camera, or first the page that says what it is for. It is known before that page comes, so nothing on it changes afterwards. */
    scan: async (kind: Kind = 'sign') => { const may = await Camera.getCameraPermissionsAsync(); router.push(may.granted ? { pathname: '/camera', params: { kind } } : { pathname: '/door/allow', params: { kind, ...(may.canAskAgain ? {} : { off: '1' }) } }); },
    noMail: (who?: string) => router.push({ pathname: '/sheet/no-mail', params: who ? { who } : {} }),
  };
};

/** What the first page says once, after something that ended there. Whoever deletes their account is out before anything could tell them. */
export const farewell = { gone: false };
