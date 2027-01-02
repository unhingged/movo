import { memo, useRef } from 'react';
import { ScrollView, View, type ScrollViewInstance } from 'react-native';
import type { PlayStart } from '@/api/types';
import { clock, CORNER } from '@/look';
import { Shot } from '@/player';
import type { Box } from './Panel';
import { Part } from './rows';

/** The chapters of a film, with the one that runs. A press goes to its start. Their pictures are movo's small ones, so a film that has none yet shows only names. */
export function Chapters({ film: f, at, ...box }: { film: PlayStart; at: number; onJump: (to: number) => void } & Box) {
  // Drawn anew when another one begins, and not four times a second
  let here = 0;
  f.chapters.forEach((c, i) => { if (at + 0.5 >= c.at) here = i; });
  return <List film={f} here={here} {...box} />;
}

const List = memo(function List({ film: f, here, edge, top, bottom, head, onJump }: { film: PlayStart; here: number; onJump: (to: number) => void } & Box) {
  const scroll = useRef<ScrollViewInstance>(null), went = useRef(false), list = f.chapters;
  return (
    <ScrollView ref={scroll} contentContainerStyle={{ paddingHorizontal: edge - 7, paddingTop: top, paddingBottom: bottom, gap: 4 }} showsVerticalScrollIndicator={false}>
      {head && <View style={{ marginHorizontal: 7 - edge }}>{head}</View>}
      {list.map((c, i) => {
        const now = i === here, time = clock(c.at), until = list[i + 1]?.at ?? f.length;
        return (
          <View key={c.at} onLayout={(l) => { if (now && !head && !went.current) { went.current = true; scroll.current?.scrollTo({ y: Math.max(0, top + l.nativeEvent.layout.y - l.nativeEvent.layout.height - 12), animated: false }); } }}>
            {/* A little after its start: the first picture is often black */}
            <Part name={c.name} says={time} label={`${c.name}, at ${time}${now ? ', playing' : ''}`} now={now} onPress={() => onJump(c.at)} picture={f.strip && <Shot strip={f.strip} at={Math.min(c.at + 30, (c.at + until) / 2)} width={112} round={CORNER.wide(10)} />} />
          </View>
        );
      })}
    </ScrollView>
  );
}, (a, b) => a.film === b.film && a.here === b.here && a.edge === b.edge && a.bottom === b.bottom && a.head === b.head);
