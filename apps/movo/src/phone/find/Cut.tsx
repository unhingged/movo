/* The first lines of a text, and "more" at the end of the last one. The letters before it fade, so nothing has to lie on a picture behind it. */
import { useEffect, useState, type ReactNode } from 'react';
import { useWindowDimensions, View, type TextStyle } from 'react-native';
import { Press } from '@/kit';
import { T, useColours, useLarge, veil } from '@/look';

/** How much "more" needs with its gap, in heights of a letter, and how many letters fade. */
const MORE = 3.2, FADES = [0.86, 0.7, 0.52, 0.34, 0.17];
interface CutProps { text: string; lines: number; /** So many with large text */ grown: number; style: TextStyle & { fontSize: number; lineHeight: number }; /** What a press on it does. Without it what stands around it is the button */ onMore?: () => void; hint?: string; /** On a picture it is as bright as everything beside it */ bright?: boolean }
/** It is only a button when something of it is hidden. */
export function Cut({ text, lines, grown, style, onMore, hint = 'Opens all of it, with the facts', bright }: CutProps) {
  const c = useColours(), tone = bright ? 'label' as const : 'label2' as const, most = useLarge() ? grown : lines, scale = useWindowDimensions().fontScale, [wide, setWide] = useState(0), [cut, setCut] = useState<{ of: string; first: string; last: string } | null>(null), of = `${text} ${wide} ${most} ${scale}`, now = cut?.of === of ? cut : null;
  useEffect(() => { if (cut && cut.of !== of && !wide) setCut(null); }, [of]);
  const words: ReactNode = !now ? <T tone={tone} numberOfLines={most} style={style}>{text}</T> : (
    <>
      {now.first !== '' && <T tone={tone} numberOfLines={most - 1} style={style}>{now.first}</T>}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T tone={tone} numberOfLines={1} ellipsizeMode="clip" style={[style, { flexShrink: 1 }]}>{now.last.slice(0, -FADES.length)}{[...now.last.slice(-FADES.length)].map((x, i) => <T key={i} style={[style, { color: veil(c[tone], FADES[i]!) }]}>{x}</T>)}</T>
        <T style={[style, { fontWeight: '600' }]}>more</T>
      </View>
    </>
  );
  return (
    <View onLayout={(e) => setWide(Math.round(e.nativeEvent.layout.width))}>
      {/* The same text without an end, to know where its lines break. Nobody sees or hears it */}
      {wide > 0 && !now && <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 }}>
        <T onTextLayout={(e) => {
          const l = e.nativeEvent.lines, at = l[most - 1];
          if (l.length <= most || !at) return;
          const first = l.slice(0, most - 1).map((x) => x.text.trim()).join(' '), line = at.text.trim(), room = wide - MORE * style.fontSize * scale;
          setCut({ of, first, last: at.width <= room ? line : line.slice(0, Math.floor((line.length * room) / at.width)) });
        }} style={style}>{text}</T>
      </View>}
      {now && onMore ? <Press label={text} hint={hint} round={6} sink={1} onPress={onMore} slop={{ top: 6, bottom: 6 }}>{words}</Press> : now ? words : <View accessible={!!onMore}>{words}</View>}
    </View>
  );
}
