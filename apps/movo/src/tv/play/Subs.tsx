import { Fragment } from 'react';
import { Platform, Text, View, type TextStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import type { Playing, WordSize } from '@/player';
import { pt } from '../stage/pt';
import type { Dress } from './dress';
import { useMoves } from './kit';

const LARGE: Record<WordSize, number> = { small: 0.78, normal: 1, large: 1.36 };

/** Where the subtitles stand. They make room for everything that comes over the film. */
export interface Room { /** Points above their place */ up: number; left: number; right: number }

/** What is said right now. The words are movo's own on the TV, so that they can move, and look as somebody wants them. */
export function Subs({ cues, size, dress, room, seen, sample }: { cues: Playing['cues']; size: WordSize; dress: Dress; room: Room; seen: boolean; /** While somebody chooses how they look, and nothing is said */ sample?: string }) {
  const moves = useMoves(), fs = 27 * LARGE[size], all = !cues.length && sample ? [{ from: 0, to: 0, text: sample, top: false }] : cues;
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: seen ? 1 : 0 }, moves({ opacity: [200, 'ease'] })]}>
      {(['top', 'bottom'] as const).map((edge) => {
        const l = all.filter((c) => c.top === (edge === 'top'));
        return <Animated.View key={edge} style={[{ position: 'absolute', left: pt(room.left), right: pt(room.right), alignItems: 'center', gap: pt(3) }, edge === 'top' ? { top: pt(84) } : [{ bottom: pt(38.6), transform: [{ translateY: pt(-room.up) }] }, moves({ transform: [400, 'glide'] })]]}>{l.map((c) => <Words key={`${c.from}-${c.text}`} text={c.text} fs={fs} dress={dress} />)}</Animated.View>;
      })}
    </Animated.View>
  );
}

const PLAIN: TextStyle = { textAlign: 'center', fontWeight: '600' };
/* The drawing has three shadows on one word, and an app one for each text: so there are three of them on one another */
const shade = (blur: number, down: number, color = '#000'): TextStyle => ({ textShadowColor: color, textShadowOffset: { width: 0, height: pt(down) }, textShadowRadius: pt(blur) }), SHADES = [shade(14, 0, 'rgba(0,0,0,.9)'), shade(4, 2), shade(3, 0)];

function Words({ text, fs, dress }: { text: string; fs: number; dress: Dress }) {
  let slanted = false;
  const lines = text.split('\n'), box = dress === 'box', color = dress === 'yellow' ? '#ffe14d' : '#ffffff', font: TextStyle = { ...PLAIN, color, fontSize: pt(fs), lineHeight: pt(fs * 1.3), letterSpacing: Platform.OS === 'ios' ? pt(-0.5) : 0 };
  return (
    <View style={{ alignItems: 'center' }}>
      {lines.map((line, i) => {
        const said = line.split(/(<\/?i>)/).map((part, k) => { if (part === '<i>' || part === '</i>') { slanted = part === '<i>'; return null; } return part ? <Fragment key={k}>{slanted ? <Text style={{ fontStyle: 'italic' }}>{part}</Text> : part}</Fragment> : null; });
        // Each line has a ground of its own, and they touch without lying on one another, which would show as a darker stripe
        return box ? <View key={i} style={{ backgroundColor: 'rgba(0,0,0,.62)', borderRadius: pt(fs * 0.3), paddingHorizontal: pt(fs * 0.42), paddingTop: pt(i ? 0 : fs * 0.026), paddingBottom: pt(i < lines.length - 1 ? 0 : fs * 0.077) }}><Text allowFontScaling={false} style={font}>{said}</Text></View>
          : <View key={i}>{SHADES.map((s, k) => <Text key={k} allowFontScaling={false} style={[font, s, k < SHADES.length - 1 && { position: 'absolute', left: 0, right: 0 }]}>{said}</Text>)}</View>;
      })}
    </View>
  );
}
