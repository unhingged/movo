import { Image } from 'expo-image';
import { PixelRatio, StyleSheet, View } from 'react-native';
import { DEVICE } from '../api/device';
import { px, useDark } from '../look';
import type { Regular } from './regulars';

/* Finished pictures in a few sizes, made by scripts/faces.sh from the drawings beside them. A face on a phone needs about 100 pixels across, and the largest one on a 4K TV 840. */
const SIZES = [128, 256, 512, 880] as const, PALE = [256, 512] as const;
type Files = readonly number[];
const ART: Record<string, { full: Files; pale: Files }> = {
  cat: { full: [require('./art/cat-128.webp'), require('./art/cat-256.webp'), require('./art/cat-512.webp'), require('./art/cat-880.webp')], pale: [require('./art/cat-pale-256.webp'), require('./art/cat-pale-512.webp')] },
  owl: { full: [require('./art/owl-128.webp'), require('./art/owl-256.webp'), require('./art/owl-512.webp'), require('./art/owl-880.webp')], pale: [require('./art/owl-pale-256.webp'), require('./art/owl-pale-512.webp')] },
  ghost: { full: [require('./art/ghost-128.webp'), require('./art/ghost-256.webp'), require('./art/ghost-512.webp'), require('./art/ghost-880.webp')], pale: [require('./art/ghost-pale-256.webp'), require('./art/ghost-pale-512.webp')] },
  dog: { full: [require('./art/dog-128.webp'), require('./art/dog-256.webp'), require('./art/dog-512.webp'), require('./art/dog-880.webp')], pale: [require('./art/dog-pale-256.webp'), require('./art/dog-pale-512.webp')] },
  popcorn: { full: [require('./art/popcorn-128.webp'), require('./art/popcorn-256.webp'), require('./art/popcorn-512.webp'), require('./art/popcorn-880.webp')], pale: [require('./art/popcorn-pale-256.webp'), require('./art/popcorn-pale-512.webp')] },
  moon: { full: [require('./art/moon-128.webp'), require('./art/moon-256.webp'), require('./art/moon-512.webp'), require('./art/moon-880.webp')], pale: [require('./art/moon-pale-256.webp'), require('./art/moon-pale-512.webp')] },
  ticket: { full: [require('./art/ticket-128.webp'), require('./art/ticket-256.webp'), require('./art/ticket-512.webp'), require('./art/ticket-880.webp')], pale: [require('./art/ticket-pale-256.webp'), require('./art/ticket-pale-512.webp')] },
  curtain: { full: [require('./art/curtain-128.webp'), require('./art/curtain-256.webp'), require('./art/curtain-512.webp'), require('./art/curtain-880.webp')], pale: [require('./art/curtain-pale-256.webp'), require('./art/curtain-pale-512.webp')] },
  sofa: { full: [require('./art/sofa-128.webp'), require('./art/sofa-256.webp'), require('./art/sofa-512.webp'), require('./art/sofa-880.webp')], pale: [require('./art/sofa-pale-256.webp'), require('./art/sofa-pale-512.webp')] },
  mug: { full: [require('./art/mug-128.webp'), require('./art/mug-256.webp'), require('./art/mug-512.webp'), require('./art/mug-880.webp')], pale: [require('./art/mug-pale-256.webp'), require('./art/mug-pale-512.webp')] },
  reel: { full: [require('./art/reel-128.webp'), require('./art/reel-256.webp'), require('./art/reel-512.webp'), require('./art/reel-880.webp')], pale: [require('./art/reel-pale-256.webp'), require('./art/reel-pale-512.webp')] },
  lolly: { full: [require('./art/lolly-128.webp'), require('./art/lolly-256.webp'), require('./art/lolly-512.webp'), require('./art/lolly-880.webp')], pale: [require('./art/lolly-pale-256.webp'), require('./art/lolly-pale-512.webp')] },
};
/** The smallest one that is still sharp. The largest is there for everything above it. */
const file = (id: string, need: number, pale?: boolean) => { const sizes = pale ? PALE : SIZES, i = sizes.findIndex((n) => n >= need); return ART[id]![pale ? 'pale' : 'full'][i < 0 ? sizes.length - 1 : i]; };

/** One of the regulars, round. grows: how much larger it gets in the focus of a remote. pale: somebody else has it, so it has less colour. */
export function Picture({ of, size, grows = 1, pale, onReady }: { of: Regular; size: number; grows?: number; pale?: boolean; onReady?: () => void }) {
  const dark = useDark();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: pale ? undefined : of.ground }}>
      <Image accessible={false} source={file(of.id, PixelRatio.getPixelSizeForLayoutSize(size * grows), pale)} contentFit="cover" cachePolicy="memory" onDisplay={onReady} onError={onReady} style={StyleSheet.absoluteFill} />
      {/* A thin line keeps a dark picture off a dark page, and a light one off a light page */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: size / 2, borderWidth: DEVICE.tv ? px(2) : dark ? 1 : 0.5, borderColor: dark ? 'rgba(255,255,255,.16)' : 'rgba(14,15,18,.2)' }]} />
    </View>
  );
}
