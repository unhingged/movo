/* The small signs behind the facts of a title. Each has a thin frame, and it fills up as the picture gets better: SD has a fine frame, HD a whole one, of Full HD the half is filled, and 4K is filled, with its word
   cut out of it. What is about the same shares one frame. One family for the phone, the tablet and the TV, as large as Apple's. What stands there: signs.ts. The drawing: prototype/title/signs/board.css. */
import { Platform, Text, useWindowDimensions, View, type TextStyle } from 'react-native';
import type { SmallSign } from './signs';

/** letters and line: its word. edge: the frame. thin: a finer one, and the line between two that share a frame. side: from the frame to the word. down: so much lower than the middle of its line, where the letters stand too high. most: how far it may grow with the size of text that people set. */
export interface SignSize { letters: number; line: number; edge: number; thin: number; round: number; side: number; between: number; down?: number; most?: number }
/** 12 high, as Apple's on an iPhone */
const HAND: SignSize = { letters: 8.5, line: 10, edge: 1, thin: 0.67, round: 3.1, side: 3.4, between: 7 };
/** 15 high, where the words beside them are larger: on a tablet, and where each is explained */
export const LARGE: SignSize = { letters: 10.5, line: 13, edge: 1.1, thin: 0.67, round: 3.8, side: 4, between: 8 };
/** The ground of a filled one is light, so its word is as dark as the picture around it. */
const CUT = '#0b0d11', WORD: TextStyle = { textAlign: 'center', ...(Platform.OS === 'android' && { includeFontPadding: false, textAlignVertical: 'center' }) };

interface Part { text: string; full: boolean; /** It belongs to the sign before it, as "Full" and "HD" do */ on: boolean }
/** Those beside each other that are about the same, in one frame. */
function framed(all: SmallSign[]) {
  const frames: { of?: string; thin: boolean; parts: Part[] }[] = [];
  for (const s of all) {
    const parts = (s.draw ?? [{ text: s.text }]).map((x, i) => ({ text: x.text, full: !!x.full, on: i > 0 })), last = frames.at(-1);
    if (last && s.of && last.of === s.of) { last.parts.push(...parts); last.thin &&= !!s.thin; } else frames.push({ of: s.of, thin: !!s.thin, parts });
  }
  return frames;
}

/** They grow with the text and go on in the next line. Whoever listens hears whole words, once. */
export function SmallSigns({ of: all, ink, size: s = HAND, center, cut = CUT }: { of: SmallSign[]; ink: string; size?: SignSize; center?: boolean; /** The word of a filled one, where its ground is dark */ cut?: string }) {
  const by = Math.min(useWindowDimensions().fontScale, s.most ?? Infinity), half = (s.between * by) / 2, round = s.round * by, high = s.line * by + 2 * s.edge;
  if (!all.length) return null;
  return (
    <View accessible accessibilityLabel={all.map((x) => x.aloud).join(', ')} style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: center ? 'center' : 'flex-start', flexShrink: 1, /* Margins, because a row that is as wide as what is in it forgets its gaps when it is measured, and the last sign fell into the next line */ marginHorizontal: -half, rowGap: s.between * by }}>
      {framed(all).map(({ thin, parts }) => {
        const edge = thin ? s.thin : s.edge;
        return <View key={parts[0]!.text} style={{ flexDirection: 'row', marginHorizontal: half }}>{parts.map((p, i) => {
          // Each part draws its own piece of the frame, and a filled one is its ground alone. So nothing lies on one another: the ink lets light through, and would be brighter there
          const first = i === 0, last = i === parts.length - 1, before = parts[i - 1], side = (on: boolean) => (s.side - (on ? 1 : 0)) * by, left = first ? edge : before!.full || p.full ? 0 : s.thin, right = last ? edge : 0, near = p.on, far = !!parts[i + 1]?.on, corners = { borderTopLeftRadius: first ? round : 0, borderBottomLeftRadius: first ? round : 0, borderTopRightRadius: last ? round : 0, borderBottomRightRadius: last ? round : 0 };
          return (
            <View key={p.text} style={[corners, { height: high, justifyContent: 'center', alignItems: 'center', minWidth: parts.length > 1 ? undefined : high * 1.25 }, p.full ? { backgroundColor: ink, /* As deep as a frame, so that its word stands on the same line as the others */ paddingVertical: edge, paddingLeft: left + side(near), paddingRight: right + side(far) } : { borderColor: ink, borderTopWidth: edge, borderBottomWidth: edge, borderLeftWidth: left, borderRightWidth: right, paddingLeft: side(near), paddingRight: side(far) }]}>
              <Text numberOfLines={1} maxFontSizeMultiplier={s.most} style={[WORD, { fontSize: s.letters, lineHeight: s.line, fontWeight: thin ? '600' : '700', letterSpacing: s.letters * 0.012, color: p.full ? cut : ink, top: s.down ? s.down * by : 0 }]}>{p.text}</Text>
            </View>
          );
        })}</View>;
      })}
    </View>
  );
}
