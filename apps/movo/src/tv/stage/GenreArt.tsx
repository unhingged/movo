import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import { useKnown } from '@/api/titles';
import type { TitleCard } from '@/api/types';
import { Poster, Wide } from '@/kit';
import { MIXES } from '@/kit/mixes';
import { veil } from '@/look';
import { fromLab } from '@/phone/find/colour';
import { called, TASTE } from '@/phone/find/narrow';
import { pt, ROUND } from './pt';
import { W } from './W';

/** A colour by how light it looks, so violet isn't darker than yellow. */
const lightOf = (l: number, c: number, h: number) => fromLab([l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)]);
/** Two neighbouring tones for each genre, and what is there without a picture. */
const COLOUR = [250, 302, 78, 4, 210, 280, 158, 52, 335, 28].map((h) => [lightOf(0.84, 0.16, h + 22), lightOf(0.66, 0.21, h - 14), lightOf(0.3, 0.07, h)] as const);

/** The title each genre takes its picture from: its most voted one, and none twice. A wide picture has no lettering in the way. */
export function useGenreTitles(): Map<string, TitleCard | undefined> {
  const known = useKnown().data, had = new Set<string>();
  return new Map(TASTE.map((g) => {
    const all = (known ?? []).map((k) => k.title).filter((t) => (t.hasPoster || t.hasBackdrop) && (t.kind === g || t.genres.includes(g))), t = all.find((x) => x.hasBackdrop && !had.has(x.id)) ?? all.find((x) => !had.has(x.id)) ?? all[0];
    if (t) had.add(t.id);
    return [g, t] as const;
  }));
}
/** A genre as a cover: the picture in the genre's colours, and its name at the lower left. Its own colours go first, so its black stays black and its light becomes the genre's. Only the picture: what can be chosen and opened lies around it. */
export function GenreArt({ of: g, from: t, wide = 130, high = 195 }: { of: string; from: TitleCard | undefined; wide?: number; high?: number }) {
  const [above, below, none] = COLOUR[Math.max(0, TASTE.indexOf(g as never))]!;
  return (
    <View style={{ width: pt(wide), height: pt(high), borderRadius: pt(ROUND.cover), overflow: 'hidden', isolation: 'isolate', backgroundColor: none, justifyContent: 'flex-end' }}>
      {t && (t.hasBackdrop ? <Wide id={t.id} style={StyleSheet.absoluteFill} /> : <Poster id={t.id} title={t.name} quiet size="l" round={0} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, width: '100%', height: '100%' }} />)}
      {MIXES ? (
        <>
          {/* On an Apple TV filter: grayscale does nothing */}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: '#808080', mixBlendMode: 'saturation' }]} />
          {/* Its light parts get lighter, and black stays as it is */}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: '#1e1e1e', mixBlendMode: 'color-dodge' }]} />
          <LinearGradient colors={[above, below]} style={[StyleSheet.absoluteFill, { mixBlendMode: 'multiply' }]} />
        </>
      ) : <LinearGradient colors={[veil(below, 0.45), veil(none, 0.8)]} style={StyleSheet.absoluteFill} />}
      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,.4)', 'rgba(0,0,0,.58)']} locations={[0.5, 0.82, 1]} style={StyleSheet.absoluteFill} />
      <W size={15.5} high={19} weight="600" numberOfLines={2} style={{ color: '#fff', marginHorizontal: pt(12), marginBottom: pt(8) }}>{called(g as never)}</W>
    </View>
  );
}
