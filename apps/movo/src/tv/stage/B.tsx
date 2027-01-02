import { useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig } from 'react-native-reanimated';
import { useCalm } from '@/look';
import { useGlass } from './Clear';
import { C, DIM, HEM, INSET, pt } from './pt';
import { Sign, type SignName } from './Sign';
import { KNOB } from './sizes';
import { Spot, type SpotProps } from './Spot';
import { useInk, useOn, W } from './W';

export interface BProps extends Pick<SpotProps, 'onPress' | 'onHold' | 'hold' | 'first' | 'disabled' | 'onFocus' | 'onBlur' | 'ref' | 'hint' | 'state' | 'role' | 'onPlay' | 'onEdge'> {
  children?: string;
  icon?: SignName;
  label?: string;
  /** The one that is meant. Only a little lighter than the others, because white is what is chosen */
  main?: boolean;
  /** Only its icon, in a circle */
  round?: boolean;
  danger?: boolean;
  busy?: boolean;
  /** It lies on a picture: nearly black, so its words can be read on any. Glass, on a TV that has it and where that is switched on */
  over?: boolean;
  /** In points of the drawing */
  high?: number;
  min?: number;
  /** From its side to its words. Without a number there is a little less before an icon */
  pad?: number;
  /** How large its words are */
  size?: number;
  /** How large its icon is */
  glyph?: number;
  /** What it does is done: green */
  done?: boolean;
  plain?: boolean;
  /** Its words are less strong: what one can also do */
  soft?: boolean;
  /** Another way to be chosen, and what it lies on until then: on the page of a title */
  look?: SpotProps['look'];
  ground?: string;
  style?: StyleProp<ViewStyle>;
}
const wait = () => {};
/** A button on the TV. While it is busy it keeps the focus and does nothing: a button that can't be chosen would throw the focus away. */
export function B({ children, icon, label, main, round, danger, busy, over, high = 33, min, pad, size = 14.5, glyph, done, plain, soft, look, ground, disabled, style, ...rest }: BProps) {
  const dark = !!over && !look && !done && !plain && !ground, clear = useGlass() && dark && !disabled, left = pad ?? (icon || busy ? 14 : 17), right = pad ?? 17;
  return (
    <Spot glass={clear} look={look ?? (round ? 'round' : 'button')} round={pt(high / 2)} label={label ?? children ?? ''} disabled={disabled} onPlay={icon === 'play' ? rest.onPress : undefined} edge={plain || clear ? undefined : dark ? HEM : INSET} ground={clear ? undefined : ground ?? (done ? C.ready : plain ? undefined : dark ? DIM : main ? 'rgba(255,255,255,.26)' : 'rgba(150,156,170,.17)')} style={style} {...rest} onPress={busy ? wait : rest.onPress}
      state={{ busy: !!busy, ...rest.state }} inner={{ height: pt(high), ...(round ? { width: pt(high) } : { minWidth: min ? pt(min) : undefined, paddingLeft: pt(left), paddingRight: pt(right) }), flexDirection: 'row', alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
      <Words says={round ? '' : `${children ?? ''}|${icon ?? (busy ? 'busy' : '')}`} min={round || !min ? 0 : min - left - right} still={round}><Inside icon={icon} round={round} danger={danger} busy={busy} main={main} size={size} glyph={glyph} done={done} soft={soft}>{children}</Inside></Words>
    </Spot>
  );
}
/** What stands in a button. When it says something else, the old words go, the new ones come, and it gets as wide as they are: all of it moves. Until then it is laid out like any other. */
function Words({ says, min, still, children }: { says: string; min: number; still?: boolean; children: ReactNode }) {
  const calm = useCalm(), first = useRef(says), moved = useRef(false), [wide, setWide] = useState<number>(), row = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: pt(7) };
  if (says !== first.current) moved.current = true;
  if (still) return <View style={row}>{children}</View>;
  const goes = moved.current && wide !== undefined;
  return (
    <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' }, goes && { width: Math.max(pt(min), wide) }, goes && !calm && { transitionProperty: 'width', transitionDuration: 260, transitionTimingFunction: 'ease-in-out' }]}>
      {/* A button that goes away as a whole goes at once: only words that make room for others fade */}
      <LayoutAnimationConfig skipExiting><Animated.View key={says} entering={moved.current && !calm ? FadeIn.duration(180).delay(90) : undefined} exiting={calm ? undefined : FadeOut.duration(120)} onLayout={(e) => setWide(e.nativeEvent.layout.width)} style={[row, goes && { position: 'absolute' }]}>{children}</Animated.View></LayoutAnimationConfig>
    </Animated.View>
  );
}
function Inside({ children, icon, round, danger, busy, main, size = 14.5, glyph, done, soft }: Pick<BProps, 'soft' | 'children' | 'icon' | 'round' | 'danger' | 'busy' | 'main' | 'size' | 'glyph' | 'done'>) {
  const c = useInk(), on = useOn(), ink = done && !on ? '#0b0c0e' : danger ? c.fail : main ? c.white : soft ? c.label2 : c.label;
  return <>{busy ? <View style={{ width: pt(glyph ?? size + 1), alignItems: 'center', transform: [{ scale: size < 16 ? 0.76 : 1 }] }}><ActivityIndicator size="small" color={ink} /></View> : icon && <Sign name={icon} size={glyph ?? (round ? KNOB.size : 15)} color={ink} bold={round ? KNOB.bold : undefined} solid={icon === 'play'} />}{!round && children !== undefined && <W size={size} high={Math.ceil(size) + 3} weight="600" loose={-0.1} numberOfLines={1} style={{ color: ink }}>{children}</W>}</>;
}
