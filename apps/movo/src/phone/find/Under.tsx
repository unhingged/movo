/* The picture of an episode as the ground of its card: sharp at the top, and where the words begin it gets soft and dark. */
import { Image } from 'expo-image';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { art } from '@/api/client';
import { Wide } from '@/kit';
import { Blend } from '@/kit/Blend';
import { useCalm, veil } from '@/look';
import { onDevice } from './small';
import { soften } from './soften';

/** What every card with words on it is made of, in light and in dark. */
export const DIM = '#14161b';
const MOST = 160, softs = new Map<string, string | null>();
/** One after the other: asked for several at once, expo-image mixes up their colours (lit.ts). */
let queue: Promise<unknown> = Promise.resolve();
const make = (path: `/${string}`) => {
  const now = queue.then(async () => {
    if (softs.has(path)) return;
    const ref = await Image.loadAsync(await onDevice(art(`${path}?size=small`)), { maxWidth: 64, maxHeight: 36 }), hash = await Image.generateBlurhashAsync(ref, [6, 5]);
    softs.set(path, hash ? soften(hash) : null);
    for (const k of softs.keys()) { if (softs.size <= MOST) break; softs.delete(k); }
  });
  queue = now.catch(() => null);
  return now;
};
function useSoft(path: `/${string}`) {
  const [, draw] = useState(0);
  useEffect(() => { if (softs.has(path)) return; let here = true; void make(path).then(() => { if (here) draw((n) => n + 1); }, () => { /* Then the card is only dark there */ }); return () => { here = false; }; }, [path]);
  return softs.get(path);
}

/** width: how wide the card is. quiet: how much its sharp part steps back, for one that is watched or isn't here. */
export function Under({ id, season, episode, width, quiet = 0, onMissing }: { id: string; season: number; episode: number; width: number; quiet?: number; onMissing: () => void }) {
  const high = Math.round((width * 9) / 16), soft = useSoft(`/art/${encodeURIComponent(id)}/${season}/${episode}`), calm = useCalm();
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: DIM }]}>
      <View style={{ height: high }}>
        <Wide id={id} season={season} episode={episode} onMissing={onMissing} style={StyleSheet.absoluteFill} />
        {quiet > 0 && <View style={[StyleSheet.absoluteFill, { backgroundColor: veil('#0a0b0e', quiet) }]} />}
        {/* Its end is dark by itself, so there is never a line, also before the soft one is there */}
        <Blend colors={[veil(DIM, 0), DIM]} locations={[0.6, 1]} style={StyleSheet.absoluteFill} />
      </View>
      {soft && <Image source={{ uri: soft }} contentFit="fill" cachePolicy="memory" transition={calm ? 0 : 200} style={StyleSheet.absoluteFill} />}
      <Shade at={[[0.26, 0], [0.5, 0.72], [1, 0.8]]} />
    </View>
  );
}
/** The dark for the words: from where, and how much. */
export const Shade = ({ at }: { at: [at: number, much: number][] }): ReactNode => <Blend colors={at.map(([, much]) => veil(DIM, much)) as [string, string]} locations={at.map(([y]) => y) as [number, number]} style={StyleSheet.absoluteFill} />;
