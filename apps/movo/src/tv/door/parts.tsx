import { useEffect, useMemo, type ReactNode } from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';
import { useCalm } from '@/look';
import { frame, InRoom, RoomState } from '../stage/keep';
import { C, INSET, pt } from '../stage/pt';
import { Sign, type SignName } from '../stage/Sign';
import { GLIDE, Spot, type SpotProps } from '../stage/Spot';
import { Title, useInk, W } from '../stage/W';

/** Comes up into its place, one after the other. */
export function Come({ i = 0, style, children }: { i?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const calm = useCalm();
  return <Animated.View style={[style, !calm && { animationName: { from: { opacity: 0, transform: [{ translateY: pt(18) }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } }, animationDuration: 500, animationDelay: i * 50, animationTimingFunction: GLIDE, animationFillMode: 'backwards' }]}>{children}</Animated.View>;
}
export const POP = cubicBezier(0.2, 0.9, 0.3, 1.3);

/** One step of the door. It has its own first place, and the focus begins there. */
export function Step({ children }: { children: ReactNode }) {
  const room = useMemo(() => new RoomState(true), []);
  useEffect(() => frame.enter(room), [room]);
  return <InRoom value={room}><View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View></InRoom>;
}

/** At the left, in the middle of its height. */
export const Left = ({ children }: { children: ReactNode }) => <View pointerEvents="box-none" style={{ position: 'absolute', left: pt(48), top: 0, bottom: 0, width: pt(420), justifyContent: 'center' }}>{children}</View>;
export const Over = ({ children }: { children: string }) => <W size={17} high={22} weight="600" tone="label2" numberOfLines={1} style={{ marginBottom: pt(10) }}>{children}</W>;
export const Head = ({ children, size = 42, high = 45, center }: { children: string; size?: number; high?: number; center?: boolean }) => <Title size={size} high={high} tight={-0.033} center={center} lineBreakStrategyIOS="none" accessibilityRole="header" style={{ fontFamily: 'MovoSans-Bold' }}>{children}</Title>;
export const Lead = ({ children, size = 18, after = 12, center }: { children: ReactNode; size?: number; after?: number; center?: boolean }) => <W size={size} high={25} center={center} style={{ marginTop: pt(after), maxWidth: pt(520), color: '#d3d6dc', ...(center ? { alignSelf: 'center' as const } : {}) }}>{children}</W>;

/** What to do on the phone, one after the other. Words between stars are strong: "Press *Let it in* on the phone." */
export const Steps = ({ children }: { children: string[] }) => (
  <View style={{ marginTop: pt(22), gap: pt(14) }}>{children.map((t, i) => (
    <View key={t} accessible accessibilityLabel={`${i + 1}. ${t.replaceAll('*', '')}`} style={{ flexDirection: 'row', alignItems: 'center', gap: pt(14) }}>
      <View style={{ width: pt(34), height: pt(34), borderRadius: pt(17), alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(150,156,170,.29)' }}><W size={17} high={25} weight="700">{String(i + 1)}</W></View>
      <W size={19} high={25} style={{ flex: 1 }}><Strong>{t}</Strong></W>
    </View>
  ))}</View>
);
/** Words between stars, stronger than the ones around them. */
export const Strong = ({ children, weight = '700' }: { children: string; weight?: '600' | '700' }) => <>{children.split('*').map((t, i) => (i % 2 ? <Text key={i} style={{ fontWeight: weight, color: C.label }}>{t}</Text> : t))}</>;

export const Acts = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: pt(16), marginTop: pt(20) }, style]}>{children}</View>;
/** A button of the door, a little larger than the others of the TV. */
export function Go({ children, icon, main, ...rest }: { children: string; icon?: SignName; main?: boolean } & Pick<SpotProps, 'onPress' | 'first'>) {
  return <Spot look="button" round={pt(26)} label={children} edge={INSET} ground={main ? 'rgba(255,255,255,.26)' : 'rgba(150,156,170,.17)'} {...rest} inner={{ height: pt(52), paddingHorizontal: pt(24), flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: pt(8) }}><In icon={icon}>{children}</In></Spot>;
}
function In({ icon, children }: { icon?: SignName; children: string }) {
  const c = useInk();
  return <>{icon && <View style={{ marginLeft: pt(-3) }}><Sign name={icon} size={22} color={c.label} /></View>}<W size={18} high={22} weight="600" numberOfLines={1}>{children}</W></>;
}

/** What went wrong, in one sentence. */
export const Err = ({ children }: { children: string }) => <View accessible accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ minHeight: pt(48), marginTop: pt(10), flexDirection: 'row', alignItems: 'center', gap: pt(9) }}><Sign name="warn" size={20} tone="fail" /><W size={16} high={22} tone="fail" style={{ flexShrink: 1 }}>{children}</W></View>;
