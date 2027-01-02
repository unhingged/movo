import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { art } from '@/api/client';
import { Still } from '@/kit/Still';
import { hue, useCalm } from '@/look';
import { useFirst } from './Quiet';

const at = encodeURIComponent;
/** What movo has no picture for, so nobody asks for it again with every row. Until the app starts anew. */
const none = new Set<string>();
type Path = `/${string}`;
export const wideOf = (id: string, large?: boolean): Path => `/art/${at(id)}/backdrop${large ? '?size=large' : ''}`;
export const stillOf = (id: string, season: number, episode: number): Path => `/art/${at(id)}/${season}/${episode}`;
/** An address that stillOf wrote */
const EPISODE = /^\/art\/[^/]+\/\d+\/\d+$/;

/** Where a picture will be. Its own colours come with it, and not before: a wall of them would flash */
export const PLACE = '#1e1f22';
/** The first picture that there is, one after the other. Without any it is the colour of the title. It fades in once, and is simply there when somebody comes back. */
export function Art({ id, paths, top, soft }: { id: string; paths: Path[]; /** Which part of an upright picture is shown in a wide frame */ top?: number; /** Out of focus by so much */ soft?: number }) {
  const [, again] = useState(0), calm = useCalm(), path = paths.find((p) => !none.has(p)), shown = useFirst(!!path), h = hue(id, 31, 7);
  const look = { accessible: false, blurRadius: soft, contentFit: 'cover', contentPosition: path?.endsWith('/poster') && top !== undefined ? { top: `${top}%`, left: '50%' } : 'center', cachePolicy: 'memory-disk', transition: { duration: calm ? 0 : 180, skipOnCacheHit: 'memory' }, onDisplay: shown, onError: () => { if (path) none.add(path); if (paths.every((p) => none.has(p))) shown(); again((n) => n + 1); }, style: StyleSheet.absoluteFill } as const;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: PLACE }]}>
      {!path && <LinearGradient colors={[`hsl(${h},34%,34%)`, `hsl(${(h + 40) % 360},40%,16%)`]} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFill} />}
      {path && (EPISODE.test(path) ? <Still path={path} {...look} /> : <Image {...look} source={art(path)} recyclingKey={path} />)}
    </View>
  );
}
