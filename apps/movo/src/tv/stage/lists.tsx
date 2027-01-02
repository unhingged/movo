import { Children, createContext, useContext, type ReactNode } from 'react';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { mix, useCalm, type Said } from '@/look';
import { useInSheet } from './keep';
import { inkOf } from './Cover';
import { useCard } from './Glow';
import { C, EDGE, pt, ROUND, SHEET } from './pt';
import { ROW } from './sizes';
import { Fold, Stack } from './Quiet';
import { Calm } from './Room';
import { Sign, type SignName } from './Sign';
import { Spot, type SpotProps } from './Spot';
import { useInk, useOn, useStrong, W } from './W';

type Tone = Said['tone'];
/** What the cards of this place are made of. */
export const useGround = () => { const card = useCard(), sheet = useInSheet(); return sheet ? SHEET.card : card; };

/** Lines on a card of their own, with a name over them and a word under them. */
export function Group({ head, foot, children, style, after = 30 }: { head?: string; foot?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle>; after?: number }) {
  const ground = useGround(), sheet = useInSheet(), ink = useStrong()(ROW.ink), all = Children.toArray(children).filter(Boolean);
  // A line that comes or goes takes its place with it, and with the last one the whole card closes
  return (
    <Fold open={all.length > 0}><View style={[{ marginBottom: pt(sheet ? 10 : after) }, style]}>
      {/* On a page it is as pale as the name of a row (stage/Shelf.tsx) */}
      {head && <W size={ROW.size} high={ROW.line} weight="600" accessibilityRole="header" style={[{ marginHorizontal: pt(4), marginBottom: pt(7) }, !sheet && { color: `rgba(255,255,255,${ink})` }]}>{head}</W>}
      <View style={{ borderRadius: pt(ROUND.card), backgroundColor: ground, boxShadow: EDGE }}><Stack round={(x, i, n) => <InGroup value={{ i, n }}>{x}</InGroup>}>{all}</Stack></View>
      {foot != null && (typeof foot === 'string' ? <Foot>{foot}</Foot> : foot)}
    </View></Fold>
  );
}
const Place = createContext({ i: 0, n: 1 }), InGroup = Place;
/** Which line of its card this is. */
export const usePlace = () => useContext(Place);
export const Foot = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[{ marginTop: pt(10), marginHorizontal: pt(4) }, style]}><W size={11.5} high={15} weight="500" tone="label2">{children}</W></View>;

/** An icon on a small square of its own. */
export function Glyph({ name, tone }: { name: SignName; tone?: Tone }) {
  const c = useInk(), on = useOn(), ground = useGround(), ink = tone && tone !== 'off' ? c[inkOf(tone)] : undefined;
  return <View style={{ width: pt(30), height: pt(30), borderRadius: pt(8), alignItems: 'center', justifyContent: 'center', backgroundColor: ink ? mix(ink, on ? '#ffffff' : ground, on ? 0.14 : 0.13) : c.fill }}><Sign name={name} size={16} color={ink ?? c.label} /></View>;
}

/** One or two words about a state, or about a file: "4K". */
export function Pill({ tone = 'off', icon, over, children }: { tone?: Tone; icon?: SignName; /** It lies on a picture */ over?: boolean; children: string }) {
  const c = useInk(), on = useOn(), ground = useGround(), ink = c[inkOf(tone)];
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(5), minHeight: pt(20), paddingVertical: pt(2), paddingLeft: pt(icon ? 7 : 8), paddingRight: pt(8), borderRadius: pt(99), alignSelf: 'flex-start', backgroundColor: over ? 'rgba(12,13,16,.82)' : tone === 'off' ? c.fill : mix(ink, on ? '#ffffff' : ground, 0.11) }}>{icon && <Sign name={icon} size={11} color={ink} bold={2.6} />}<W size={11.5} high={15} weight="600" num numberOfLines={1} style={{ color: ink }}>{children}</W></View>;
}

export function Toggle({ on: yes }: { on: boolean }) {
  const chosen = useOn(), calm = useCalm();
  return <Animated.View style={[{ width: pt(52), height: pt(24), borderRadius: pt(12), backgroundColor: yes ? '#2c9a55' : chosen ? 'rgba(14,15,18,.2)' : C.fill2 }, !calm && { transitionProperty: 'backgroundColor', transitionDuration: 180 }]}><Animated.View style={[{ position: 'absolute', top: pt(2), left: pt(2), width: pt(32), height: pt(20), borderRadius: pt(10), backgroundColor: '#fff', boxShadow: `0 ${pt(2)}px ${pt(5)}px rgba(0,0,0,.22)`, transform: [{ translateX: yes ? pt(16) : 0 }] }, !calm && { transitionProperty: 'transform', transitionDuration: 240, transitionTimingFunction: 'ease-in-out' }]} /></Animated.View>;
}

export interface RowProps extends Partial<Pick<SpotProps, 'onPress' | 'onHold' | 'hold' | 'first' | 'label' | 'hint' | 'role' | 'state' | 'onFocus' | 'ref' | 'disabled'>> {
  title: string;
  /** Under it, or something else than words */
  sub?: ReactNode;
  icon?: SignName;
  tone?: Tone;
  /** In place of the icon: a cover, a face */
  img?: ReactNode;
  /** At the end: a word, a pill */
  trail?: ReactNode;
  chevron?: boolean;
  /** One of several, and this one has the tick */
  chosen?: boolean;
  /** It is on or off */
  toggle?: boolean;
  danger?: boolean;
  /** Read already, so the title is less strong */
  old?: boolean;
  high?: number;
  lines?: number;
  size?: [title: [number, number], sub: [number, number]];
}
/** One line of a list. As a whole it is chosen and pressed. Without onPress it only says something. */
export function Row({ title, sub, icon, tone, img, trail, chevron, chosen, toggle, danger, old, high = 50, lines = 2, size = [[14.5, 19], [11.5, 15]], onPress, label, role, state, ...rest }: RowProps) {
  const { i } = usePlace(), sheet = useInSheet(), says = [title, typeof sub === 'string' ? sub : null, typeof trail === 'string' ? trail : null].filter(Boolean).join(', ');
  const body = <Body {...{ title, sub, icon, tone, img, trail, chevron, chosen, toggle, danger, old, lines, size, press: !!onPress }} />, inner: ViewStyle = { minHeight: pt(high), flexDirection: 'row', alignItems: 'center', gap: pt(12), paddingVertical: pt(8), paddingHorizontal: pt(14) };
  const line = i > 0 && <View pointerEvents="none" style={{ position: 'absolute', left: pt(icon || img ? 46 : 14), right: 0, top: 0, height: pt(0.5), backgroundColor: C.sep }} />;
  const it = onPress ? (
    <Spot look="row" round={pt(8)} label={label ?? says} onPress={onPress} role={role ?? (toggle !== undefined ? 'switch' : chosen !== undefined ? 'radio' : 'button')} state={{ ...(toggle !== undefined ? { checked: toggle } : chosen !== undefined ? { checked: chosen } : {}), ...state }} inner={inner} {...rest}>{body}</Spot>
  ) : <View accessible accessibilityLabel={label ?? says} style={inner}>{body}</View>;
  return sheet ? <View>{line}{it}</View> : <Calm>{line}{it}</Calm>;
}
function Body({ title, sub, icon, tone, img, trail, chevron, chosen, toggle, danger, old, lines, size: [t, s], press }: RowProps & { press: boolean; size: [[number, number], [number, number]] }) {
  const calm = useCalm();
  return (
    <>
      {img ?? (icon && <Glyph name={icon} tone={danger ? 'fail' : tone} />)}
      <View style={{ flex: 1, minWidth: 0 }}>
        <W size={t[0]} high={t[1]} weight={old ? '500' : '600'} numberOfLines={lines} tone={danger ? 'fail' : 'label'}>{title}</W>
        {typeof sub === 'string' ? sub !== '' && <W size={s[0]} high={s[1]} tone="label2" num numberOfLines={3}>{sub}</W> : sub}
      </View>
      {typeof trail === 'string' ? <W size={14.5} high={19} weight="500" tone="label2" num numberOfLines={1}>{trail}</W> : trail != null && trail !== false ? <View>{trail}</View> : null}
      {toggle !== undefined && <Toggle on={toggle} />}
      {chosen && <Animated.View entering={calm ? undefined : FadeIn.duration(140)} exiting={calm ? undefined : FadeOut.duration(100)}><Sign name="check" size={14} tone="label2" bold={2.4} /></Animated.View>}
      {(chevron ?? (press && chosen === undefined && toggle === undefined)) && <Sign name="next" size={13} tone="label3" bold={2.4} />}
    </>
  );
}
