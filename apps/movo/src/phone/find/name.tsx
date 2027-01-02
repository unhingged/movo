import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import { lettering } from '@/api/client';
import { T, useCalm, usePad } from '@/look';
import Animated from 'react-native-reanimated';
import { leaving } from '@/kit/soft';
import { ink } from './colour';
import type { Ink } from './inks';
import { inkReady, inks, useInks } from './white';

/** How wide a lettering is for its height, whether it is the white one of movo, and whether the app has to make it white: a black one nobody could read on the picture. null: there is none. */
interface Drawn { ratio: number; white: boolean; dark: boolean }
const known = new Map<string, Drawn | null>(), asked = new Map<string, Promise<void>>();
async function drawn(id: string, says: Ink): Promise<Drawn | null> {
  const white = says === 'white', ref = await Image.loadAsync(lettering(id, white), { maxWidth: 640, maxHeight: 640 }), kind = await Image.generateThumbhashAsync(ref).then(ink, () => 'light');
  return kind ? { ratio: ref.width / Math.max(1, ref.height), white, dark: kind === 'dark' && says !== 'colours' } : null;
}
inks.again(async (id, says) => { const next = known.has(id) ? await drawn(id, says) : undefined; return () => { if (next !== undefined) known.set(id, next); }; });
function look(id: string) {
  const old = asked.get(id);
  if (old) return old;
  const now = (async () => { known.set(id, await drawn(id, await inkReady(id))); })().catch(() => { known.set(id, null); }).finally(() => asked.delete(id));
  asked.set(id, now);
  return now;
}
/** Knows the shape of a lettering before it is seen, so its place is right from the start. */
export const nameReady = (id: string, none?: boolean): Promise<unknown> => (none || known.has(id) ? Promise.resolve() : look(id));
/** Whether its place is known: how high it is, or that it is written out. */
export const nameKnown = (id: string, none?: boolean) => !!none || known.has(id);

/** An iPhone puts letters at the top of a line that is lower than the font wants it. This brings them back to its middle. */
const drop = (by: number) => (Platform.OS === 'ios' ? { transform: [{ translateY: by }] } : {});

interface NameProps { id: string; title: string; none?: boolean; width: number; height: number; left?: boolean; /** On a card: its written name is no larger than a heading */ small?: boolean; /** It can be seen: the lettering is drawn, or the name is written */ onReady?: () => void; /** Only its room, as much as a lettering takes at most while its height isn't known */ room?: boolean }
/** The name of a title on its picture: its own lettering, as high as it really is, or its name in movo's font. none: movo knows that there is no lettering. */
export function Name({ id, title, none, width, height, left, small, onReady, room }: NameProps) {
  const [, draw] = useState(0), calm = useCalm(), pad = usePad(), screen = useWindowDimensions().width, of = known.get(id), wrote = useRef(false), /* A list can say that there is no lettering, and the title itself knows better. The written name stays until it can be seen */ no = none || of === null || (!of && wrote.current);
  useInks();
  useEffect(() => {
    // Its room alone asks for nothing: whoever shows it does
    if (none || room || known.has(id)) return;
    let here = true;
    void look(id).then(() => { if (here) draw((n) => n + 1); });
    return () => { here = false; };
  }, [id, none]);
  useEffect(() => { if (no) onReady?.(); }, [no, id]);
  // On a tablet the letters grow with the window, as in the browser
  const by = (much: number, least: number, most: number, high: number, close: number) => { const size = Math.round(2 * Math.max(least, Math.min(most, screen * much))) / 2; return { fontSize: size, lineHeight: Math.round(size * high), letterSpacing: -size * close, ...drop(size * 0.185) }; };
  if (no) {
    wrote.current = true;
    if (small) return <T kind="name" numberOfLines={2} style={{ color: '#fff', maxWidth: '86%' }}>{title}</T>;
    const text = <T kind="big" center={!left} maxFontSizeMultiplier={1.25} style={[{ color: '#fff' }, /* Android cuts the letters off where the line ends, and these lines are too low for a g */ Platform.OS === 'android' && { overflow: 'visible' }, pad ? (title.length > 40 ? by(0.029, 26, 40, 1.08, 0.036) : title.length > 20 ? by(0.039, 32, 54, 1.04, 0.045) : by(0.05, 38, 68, 1, 0.045)) : title.length > 40 ? { fontSize: 24, lineHeight: 26, letterSpacing: -0.86, ...drop(3.5) } : title.length > 20 ? { fontSize: 30.5, lineHeight: 32, letterSpacing: -1.37, ...drop(5) } : { fontSize: 40, lineHeight: 40, letterSpacing: -1.8, ...drop(7.5) }]}>{title}</T>;
    return onReady || room ? text : <Animated.View exiting={leaving(200)}>{text}</Animated.View>;
  }
  // Its place stays free until it is there, so nothing jumps
  if (!of) return <View accessible accessibilityRole="header" accessibilityLabel={title} style={{ height }} />;
  const high = Math.max(36, Math.min(height, width / of.ratio));
  if (room) return <View style={{ height: high }} />;
  return <Image accessible accessibilityRole="header" accessibilityLabel={title} source={lettering(id, of.white)} recyclingKey={id} contentFit="contain" tintColor={of.dark ? '#ffffff' : undefined} transition={calm || onReady ? 0 : 200} onDisplay={onReady} onError={onReady} style={{ width: Math.min(width, high * of.ratio), height: high }} />;
}
