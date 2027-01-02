import { Image } from 'expo-image';
import { useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, linear } from 'react-native-reanimated';
import { art } from '@/api/client';
import { hue, useCalm } from '@/look';
import { FADES } from './move';
import { pt } from './pt';
import { Shade } from './Shade';
import { COVER } from './sizes';
import { W } from './W';

/** What is added at the bottom of a cover: the picture goes on there as in a mirror. */
export const Mirror = ({ id, bare }: { id: string; /** It has no picture */ bare?: boolean }) => (
  <View style={{ position: 'absolute', left: 0, right: 0, top: pt(COVER.high) - 1, height: pt(COVER.more) + 2, overflow: 'hidden', backgroundColor: bare ? `hsl(${(hue(id, 31, 7) + 40) % 360},40%,20%)` : '#1e1f22' }}>
    {!bare && <Image accessible={false} source={art(`/art/${encodeURIComponent(id)}/poster`)} contentFit="cover" cachePolicy="memory-disk" transition={0} style={{ width: '100%', height: pt(COVER.high), marginTop: -1, transform: [{ scaleY: -1 }] }} />}
  </View>
);
/** And it gets dark. White on it has more than 4.5 to 1, also on a white picture. */
export const Dark = ({ bare }: { bare?: boolean }) => <Shade colour="#000000" stops={bare ? COVER.plain : COVER.below} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: pt(COVER.high + COVER.more) + 1 }} />;
/** The line on that. */
export const TailLine = ({ children }: { children: string }) => (
  <View style={{ position: 'absolute', left: pt(COVER.side), right: pt(COVER.side), top: pt(COVER.high + COVER.more - 2 * COVER.foot), height: pt(2 * COVER.foot), justifyContent: 'center' }}>
    <W size={COVER.size} high={COVER.line} weight="500" center num numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color: 'rgba(255,255,255,.95)' }}>{children}</W>
  </View>
);

/** It is long at once, and short again slowly: a spring without a swing, half a second. */
const GETS = { transitionDuration: 100, transitionTimingFunction: 'ease-out' } as const, LETS = { transitionDuration: 500, transitionTimingFunction: linear(0, 0.13, 0.36, 0.56, 0.715, 0.82, 0.89, 0.935, 0.96, 0.98, 1) } as const;
/**
 * A cover that gets longer at its bottom while it is chosen, for one line about it, as on an Apple TV. What it lies in is as high as the longer one and lifts it (Spot.tsx), so at rest it stands in the middle of that.
 * Only transforms move. Two windows lie in each other, one goes up and the other down, and what is in them stays where it is. They cut only once it was chosen: on a page full of covers each one would bring two more of them.
 */
export function Long({ id, on, bare, round, line, picture, children }: { id: string; on: boolean; bare?: boolean; round: number; line: string; /** round: how round it is. past: so far it goes over its edges, or its own thin line would be seen in the middle of the longer one */ picture: (round: number, past: number) => ReactNode; /** What lies on the cover */ children?: ReactNode }) {
  const calm = useCalm(), met = useRef(false), more = pt(COVER.more), whole = { position: 'absolute', left: 0, right: 0, top: 0, height: pt(COVER.high) } as const;
  if (on) met.current = true;
  const cuts = met.current, cut = cuts && { borderRadius: round, overflow: 'hidden' as const }, past = cuts ? StyleSheet.hairlineWidth : 0;
  const goes = (y: number) => [StyleSheet.absoluteFill, { transform: [{ translateY: on ? 0 : y }] }, !calm && { transitionProperty: 'transform' as const, ...(on ? GETS : LETS) }], seen = (is: boolean, comes: number, goes: number) => ({ opacity: is ? 1 : 0, transitionProperty: 'opacity' as const, transitionDuration: is ? comes : goes });
  return (
    <Animated.View collapsable={false} style={[goes(more / 2), cut]}>
      <Animated.View collapsable={false} style={[goes(-more), cut]}>
        <Animated.View collapsable={false} style={goes(more)}>
          <View style={[whole, { left: -past, right: -past, top: -past, height: undefined }]}>{picture(cuts ? 0 : round, past)}</View>
          {/* It is a part of the picture: it is there as soon as the window opens, and until it is closed again */}
          {cuts && <View pointerEvents="none" style={StyleSheet.absoluteFill}><Mirror id={id} bare={bare} /></View>}
          {cuts && <Animated.View pointerEvents="none" entering={FadeIn.duration(100).reduceMotion(FADES)} style={StyleSheet.absoluteFill}><Animated.View style={[StyleSheet.absoluteFill, seen(on, 100, 300)]}><Dark bare={bare} /></Animated.View></Animated.View>}
          <View pointerEvents="none" style={[whole, !cuts && { borderRadius: round, overflow: 'hidden' }]}>{children}</View>
          {cuts && <Animated.View pointerEvents="none" entering={FadeIn.duration(100).reduceMotion(FADES)} style={StyleSheet.absoluteFill}><Animated.View style={[StyleSheet.absoluteFill, seen(on, 100, 110)]}><TailLine>{line}</TailLine></Animated.View></Animated.View>}
          {cuts && <Animated.View pointerEvents="none" style={[whole, { borderRadius: round, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,.2)' }, seen(!on, 140, 60), !on && { transitionDelay: 360 }]} />}
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}
