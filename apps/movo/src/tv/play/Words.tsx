import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { pt } from '../stage/pt';
import { W } from '../stage/W';
import { Ink, inkOf, Mark, Spot, useMoves } from './kit';
import { Pane } from './Pane';
import { Open } from './Tools';
import { WORD } from './where';

/** The words below the bar: Info, Episodes or Chapters, and Next episode. What the first two open lies right under them. */
export function Words({ seen, on, open, all }: { seen: boolean; on: string | null; /** The one that is open, "w:info" */ open: string | null; all: { id: string; name: string }[] }) {
  return <View style={{ height: pt(WORD.high), flexDirection: 'row', gap: pt(WORD.between) }}>{all.map((w) => <Word key={w.id} on={on === w.id} open={open === w.id} seen={seen} opens={w.id !== 'w:next'}>{w.name}</Word>)}</View>;
}

function Word({ on, open, seen: all, opens, children }: { on: boolean; open: boolean; seen: boolean; opens: boolean; children: string }) {
  // Chapters and episodes are known a moment after the film. What has just come has nothing to fade from, so it begins unseen
  const moves = useMoves(), [here, comes] = useState(false), seen = all && here;
  useEffect(() => comes(true), []);
  return (
    <Spot on={on} label={children} state={opens ? { expanded: open } : undefined}>
      <Animated.View collapsable={false} style={[{ height: pt(WORD.high), paddingHorizontal: pt(WORD.side), justifyContent: 'center', transform: [{ scale: on ? WORD.scale : 1 }] }, moves({ transform: [300, 'snap'] })]}>
        <Pane round={WORD.high / 2} seen={seen} />
        <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: seen ? 1 : 0 }, moves({ opacity: [220, 'ease'] })]}><Open is={open && !on} round={WORD.high / 2} /><Mark on={on} round={WORD.high / 2} grows={WORD.grows} /></Animated.View>
        <Animated.View style={[{ opacity: seen ? 1 : 0 }, moves({ opacity: [220, 'ease'] })]}><Ink on={on}>{(dark) => <W size={WORD.size} high={19} weight="600" numberOfLines={1} style={{ color: inkOf(dark) }}>{children}</W>}</Ink></Animated.View>
      </Animated.View>
    </Spot>
  );
}
