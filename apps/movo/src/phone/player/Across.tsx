import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { OVER_TIME } from '@/kit';
import { clock, T, useCalm } from '@/look';
import type { Playing } from '@/player';
import { Bar } from './Bar';
import { Below, RISE, type Low } from './Below';
import type { Small } from './Grown';
import { Pill, Word, type InPill } from './Lies';
import { Menus } from './Menus';
import { called, ends } from './said';
import type { Shape } from './shape';
import type { Sizes } from './sizes';
import { ANDROID } from './useShape';

/** What is open over the film: a menu, or something from below */
export type Opened = Small | Low;
const LOW: readonly (Opened | null)[] = ['info', 'parts'];
/** The menu, or what comes from below, or none of them */
export const lowOf = (open: Opened | null) => (LOW.includes(open) ? (open as Low) : null), menuOf = (open: Opened | null) => (LOW.includes(open) ? null : (open as Small | null));

export interface AcrossProps {
  p: Playing;
  shape: Shape;
  z: Sizes;
  /** They come with a press and leave by themselves */
  on: boolean;
  /** A finger is on the bar: only the bar, the time and the small picture stay */
  pulls: boolean;
  /** The film is known, and nothing is wrong */
  there: boolean;
  /** Speed, sound and subtitles */
  picks: InPill[];
  /** Under the bar */
  words: { key: string; says: string; open?: boolean; onPress: () => void }[];
  open: Opened | null;
  onClose: () => void;
  /** How far the title, the bar and the words reach up, so that what comes by itself can stand above them */
  onReach: (high: number) => void;
  onEpisode: (n: number) => void;
  onPull: (on: boolean) => void;
  /** Something was pressed: they stay a little longer */
  onTouch: () => void;
}

/** What lies at the bottom of the picture while the device lies: what it is, where it is, and what else there is. The rest is in Always. Each part fades by itself, because glass does. */
export function Across({ p, shape: s, z, on, pulls, there, picks, words, open, onClose, onReach, onEpisode, onPull, onTouch }: AcrossProps) {
  const f = p.film, seen = on && there, rest = seen && !pulls, low = lowOf(open), menu = menuOf(open), calm = useCalm();
  // An iPhone knows from the menu that nothing else counts while it is open. Android has to be told
  const hush = menu ? 'no-hide-descendants' as const : 'auto' as const;
  const fade = (seen: boolean) => ({ opacity: seen ? 1 : 0, transitionProperty: 'opacity', transitionDuration: OVER_TIME }) as const;
  // From below comes only what is as high as its words. The bar, the title and the words above it go up by that
  const rise = useSharedValue(0), high = useSharedValue(z.shelf), pulled = useSharedValue(0), go = useCallback((v: number) => (calm ? v : withTiming(v, RISE)), [calm]), [foot, setFoot] = useState(z.over + z.bar + z.under + z.word);
  const tells = useCallback((h: number) => { high.value = rise.value === 0 ? h : go(h); rise.value = go(1); }, [go, high, rise]);
  useEffect(() => { if (!low) rise.value = go(0); }, [low, go, rise]);
  const goes = useAnimatedStyle(() => ({ transform: [{ translateY: pulled.value - rise.value * (high.value + 14) }] }));
  const done = useCallback((act: () => void) => { onClose(); act(); onTouch(); }, [onClose, onTouch]);
  // Once a second is enough for the eye. Every change is also told to a screen reader, and four a second keep it busy
  const at = Math.floor(p.at), ahead = Math.ceil(p.ahead / 5) * 5, [finger, setFinger] = useState<number | null>(null), says = Math.floor(finger ?? at), line = f ? called(f) : '', time = { color: 'rgba(255,255,255,.78)', fontSize: 13, lineHeight: 16, fontWeight: '500' } as const;
  return (
    <View pointerEvents={on ? 'box-none' : 'none'} accessibilityElementsHidden={!on} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'} style={StyleSheet.absoluteFill}>
      {f && (
        <Animated.View pointerEvents="box-none" importantForAccessibility={hush} onLayout={(e) => onReach(z.bottom + e.nativeEvent.layout.height)} style={[{ position: 'absolute', left: z.left, right: z.right, bottom: z.bottom }, goes]}>
          {/* On Android the bar takes a finger beside it too. Without this order the lower edge of these buttons would open a menu and jump as well */}
          <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 20, zIndex: ANDROID ? 1 : undefined }}>
            <Animated.View accessible accessibilityLabel={`${f.name}. ${f.episode != null ? `Season ${f.season}, episode ${f.episode}. ${f.episodeName ?? ''}. ` : ''}${ends(p)}`} pointerEvents="none" style={[{ flex: 1, minWidth: 0 }, fade(rest)]}>
              <T kind="name" accessibilityRole="none" numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontSize: 20, lineHeight: 25, letterSpacing: -0.36, color: '#fff' }}>{f.name}</T>
              <View style={{ flexDirection: 'row' }}>
                {!!line && <T kind="small" numberOfLines={1} maxFontSizeMultiplier={1.28} style={[small, { flexShrink: 1 }]}>{line}</T>}
                <T kind="small" num numberOfLines={1} maxFontSizeMultiplier={1.28} style={[small, { flexShrink: 0 }]}>{`${line ? '  ·  ' : ''}${ends(p)}`}</T>
              </View>
            </Animated.View>
            <Pill items={picks} label="Speed, sound and subtitles" seen={rest && !menu} z={z} />
          </View>
          <View pointerEvents="box-none" onLayout={(e) => setFoot(e.nativeEvent.layout.height)}>
            <Animated.View pointerEvents="box-none" style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, /* The times are higher than the bar */ marginTop: z.over - 4, marginBottom: z.under - 4 }, fade(seen)]}>
              <T kind="tiny" num accessible={false} maxFontSizeMultiplier={1.24} style={time}>{clock(says)}</T>
              <Bar at={at} length={p.length} ahead={ahead} chapters={f.chapters} strip={f.strip} kind={s.kind} pad={s.pad} onJump={p.jump} onPull={onPull} onSeek={setFinger} />
              <T kind="tiny" num accessible={false} maxFontSizeMultiplier={1.24} style={[time, { textAlign: 'right' }]}>{`-${clock(Math.max(0, p.length - says))}`}</T>
            </Animated.View>
            <View pointerEvents="box-none" style={{ flexDirection: 'row', gap: 8, minHeight: z.word }}>{words.map((w) => <Word key={w.key} seen={rest} z={z} open={w.open} onPress={w.onPress}>{w.says}</Word>)}</View>
          </View>
        </Animated.View>
      )}
      {/* A view of its own below the screen, and it comes up with the rest: Android gives no finger to what stands outside of its parent */}
      {f && <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 0, top: s.height - z.bottom + 14 }, goes]}><Below open={seen ? low : null} p={p} z={z} width={s.width} pulled={pulled} onHigh={tells} onClose={onClose} onTouch={onTouch} onJump={(to) => done(() => p.jump(to))} onEpisode={(n) => done(() => onEpisode(n))} /></Animated.View>}
      <Menus open={seen ? menu : null} p={p} z={z} bottom={z.bottom + foot} room={s.height - z.bottom - foot - Math.max(10, s.pad ? z.top : 0)} onTouch={onTouch} onClose={onClose} />
    </View>
  );
}
const small = { fontSize: 14, lineHeight: 18, color: 'rgba(255,255,255,.86)' } as const;
