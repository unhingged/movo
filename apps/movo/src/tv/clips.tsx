/* Trailers and extras of a title, each a row of pictures. The pictures are movo's own, so nothing is asked of YouTube before somebody presses. Then the TV's YouTube app opens. */
import { Image } from 'expo-image';
import { useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { art } from '@/api/client';
import { useCalm } from '@/look';
import type { Clip } from '@/phone/find/extras';
import { PLACE } from './stage/Art';
import { ART, pt, ROUND } from './stage/pt';
import { Shade } from './stage/Shade';
import { Shelf } from './stage/Shelf';
import { Sign } from './stage/Sign';
import { CLIP } from './stage/sizes';
import { Spot } from './stage/Spot';
import { useStrong, W } from './stage/W';
import { NO_APP, trailer } from './todo';
import type { Place } from './top';

export const Clips = ({ head, of, begin }: { head: string; of: Clip[]; begin?: (v: Place) => void }) => <Shelf head={head} items={of} of={(c) => c.video.key} width={CLIP.wide} high={CLIP.high}>{(c, i) => <One ref={i ? undefined : begin} of={c} />}</Shelf>;

/** The picture goes on below itself, very soft, and there its words stand, as on the wide pictures of Home (stage/Wide.tsx). */
function One({ of: { video: v, art: path, at }, ref }: { of: Clip; ref?: (v: Place) => void }) {
  const quiet = useStrong()(0.6), [none, setNone] = useState(false), go = () => void trailer(v.key).then((is) => { setNone(!is); if (!is) AccessibilityInfo.announceForAccessibility(NO_APP); });
  return (
    <Spot ref={ref} look="shot" round={pt(ROUND.wide)} label={`Play ${v.name}, in the YouTube app`} onPress={go} onPlay={go}>
      {(on) => (
        <View style={{ width: pt(CLIP.wide), height: pt(CLIP.high), borderRadius: pt(ROUND.wide), overflow: 'hidden', backgroundColor: PLACE }}>
          {path && <>
            <View style={{ height: pt(CLIP.picture), overflow: 'hidden' }}><Part path={path} at={at} /></View>
            {SOFTER.map(([from, to, seen]) => <View key={from} style={{ position: 'absolute', left: 0, right: 0, top: pt(from), height: pt(to - from), overflow: 'hidden', opacity: seen }}><View style={{ position: 'absolute', left: '-10%', top: pt(24 - from), width: '120%', height: pt(CLIP.high) }}><Part path={path} at={at} soft={130} /></View></View>)}
          </>}
          <Shade colour="#04060a" stops={[[0, 0], [0.13, 0.15], [0.45, 0.4], [0.66, 0.56], [0.77, 0.76], [0.82, 1]]} style={{ position: 'absolute', left: 0, right: 0, top: pt(CLIP.high - 88), bottom: 0 }} />
          <View style={{ position: 'absolute', left: pt(CLIP.side), right: pt(CLIP.side), bottom: pt(CLIP.foot) }}>
            <W size={11.5} high={15} weight="500" numberOfLines={2} style={{ color: '#fff' }}>{v.name}</W>
            <Animated.View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(5), marginTop: pt(2), opacity: on ? 1 : quiet, transitionProperty: 'opacity', transitionDuration: on ? 100 : 300 }}>{none ? <Sign name="warn" size={11} bold={2.2} color={ART.fail} /> : <Sign name="play" solid size={8} color="#fff" />}<W size={10.5} high={15} weight="500" numberOfLines={1} style={{ color: none ? ART.fail : '#fff' }}>{none ? NO_APP : 'From YouTube'}</W></Animated.View>
          </View>
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: pt(ROUND.wide), borderWidth: pt(0.5), borderColor: 'rgba(255,255,255,.14)' }]} />
        </View>
      )}
    </Spot>
  );
}
/** Where the soft picture begins to show, in fine steps: there is no mask on a TV that both of them draw */
const SOFTER: [number, number, number][] = [[84, 88, 0.12], [88, 92, 0.25], [92, 96, 0.38], [96, 100, 0.52], [100, 104, 0.66], [104, 108, 0.8], [108, 112, 0.92], [112, CLIP.high, 1]];
/** One part of a picture, so several cards with the same one don't look the same. When it doesn't come there is a calm ground. */
function Part({ path, at: [x, y, by], soft }: { path: `/${string}`; at: Clip['at']; soft?: number }) {
  const calm = useCalm(), [gone, setGone] = useState(false), far = (by - 1) * 100;
  return gone ? null : <Image source={art(path)} recyclingKey={path} accessible={false} blurRadius={soft} contentFit="cover" cachePolicy="memory-disk" transition={{ duration: calm ? 0 : 180, skipOnCacheHit: 'memory' } as never} onError={() => setGone(true)} style={{ position: 'absolute', width: `${by * 100}%`, height: `${by * 100}%`, left: `${-far * x}%`, top: `${-far * y}%` }} />;
}
