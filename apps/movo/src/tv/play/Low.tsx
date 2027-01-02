import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { pt } from '../stage/pt';
import { Title, W } from '../stage/W';
import type { Menu } from './couch';
import { INK, useMoves } from './kit';
import { Tools } from './Tools';
import { BAR, HIGH, NAME, PART, SIDE, TOOL, toolLeft, UP, WIDE, WORD } from './where';
import { Words } from './Words';

export interface LowProps {
  /** false: the film is alone */
  seen: boolean;
  /** Info, the episodes or the chapters are open: their words go up, and everything else leaves */
  open: boolean;
  /** Somebody runs through the film: only the bar stays, with the pictures above it */
  runs: boolean;
  title: string;
  /** "S1 E4 · The You You Are" and how it is read out */
  part?: string;
  aloud?: string;
  /** "Ends at 21:24" */
  ends?: string;
  on: string | null;
  menu: Menu | null;
  words: { id: string; name: string }[];
  /** The word that is open */
  word: string | null;
  bar: ReactNode; strip: ReactNode; below: ReactNode;
}
/* Dark enough at the small line that it can be read on snow. It reaches further down than the screen, and goes up by LIFT while something is open: the words stand that much higher than the small line did */
const LIFT = PART.middle - PART.line / 2 - WORD.up, STOPS: [at: number, dark: number][] = [[0, 0.9], [60, 0.9], [LIFT + 40, 0.84], [LIFT + 74, 0.7], [LIFT + 162, 0.64], [LIFT + 244, 0.26], [LIFT + 334, 0]];
const SHADE = `linear-gradient(to top, ${STOPS.map(([at, dark]) => `rgba(0,0,0,${dark}) ${((at / (HIGH + LIFT)) * 100).toFixed(2)}%`).join(', ')})`;

/** What lies at the bottom of the film: its name, the round buttons, the bar, the words, and what they open. Each of them fades by itself, or the glass would lose its blur. */
export function Low({ seen, open, runs, title, part, aloud, ends, on, menu, words, word, bar, strip, below }: LowProps) {
  const moves = useMoves(), fade = (to: boolean) => [{ opacity: to ? 1 : 0 }, moves({ opacity: [220, 'ease'] })], calm = seen && !runs, film = calm && !open, hides = { accessibilityElementsHidden: open, importantForAccessibility: open ? 'no-hide-descendants' : 'auto' } as const;
  return (
    <View pointerEvents="none" accessibilityElementsHidden={!seen} importantForAccessibility={seen ? 'auto' : 'no-hide-descendants'} style={StyleSheet.absoluteFill}>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: pt(-LIFT), experimental_backgroundImage: SHADE, opacity: seen ? 1 : 0, transform: [{ translateY: pt(open ? -LIFT : 0) }] }, moves({ opacity: [220, 'ease'], transform: [500, 'glide'] })]} />
      {/* As high as what lies in it, below the screen too: a screen reader leaves out what lies outside of its parent */}
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: pt(HIGH + UP), transform: [{ translateY: pt(!seen ? 26 : open ? -UP : 0) }] }, moves({ transform: [500, 'glide'] })]}>
        <Animated.View {...hides} accessible accessibilityLabel={[title, aloud, ends].filter(Boolean).join('. ')} style={[{ position: 'absolute', left: pt(SIDE), right: pt(WIDE - toolLeft(0) + TOOL.between), top: 0, height: pt(NAME.middle + NAME.line / 2) }, ...fade(film)]}>
          <W size={PART.size} high={PART.line} weight="500" num numberOfLines={1} style={{ position: 'absolute', left: 0, right: pt(PART.spare), top: pt(PART.middle - PART.line / 2), color: INK.label }}>{[part, part ? ends?.replace('Ends', 'ends') : ends].filter(Boolean).join(' · ')}</W>
          <Title size={NAME.size} high={NAME.line} tight={-0.041} numberOfLines={1} style={{ position: 'absolute', left: 0, right: 0, top: pt(NAME.middle - NAME.line / 2), fontFamily: 'MovoSans-Bold' }}>{title}</Title>
        </Animated.View>
        <View {...hides} style={{ position: 'absolute', left: 0, right: 0, top: pt(TOOL.middle - TOOL.size / 2), height: pt(TOOL.size) }}><Tools seen={film} on={on} open={menu} /></View>
        {strip}
        <Animated.View {...hides} style={[{ position: 'absolute', left: pt(SIDE), right: pt(SIDE), top: pt(BAR.middle - BAR.high / 2) }, ...fade(seen && !open)]}>{bar}</Animated.View>
        <View style={{ position: 'absolute', left: pt(SIDE), right: pt(SIDE), top: pt(WORD.top) }}><Words seen={calm} on={on} open={word} all={words} /></View>
        {below}
      </Animated.View>
    </View>
  );
}
