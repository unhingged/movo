import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { T, useCalm, useLarge } from '@/look';
import type { Playing } from '@/player';
import { Chapters } from './Chapters';
import { Choices } from './Choices';
import { Episodes } from './Episodes';
import { Halves } from './Halves';
import type { Known } from './known';
import { parts, under } from './said';
import type { Shape } from './shape';

const PAGE = '#0b0c0e';
export type Open = 'episodes' | 'chapters' | 'sound';

/** What stands under the picture while the device is upright: the episodes or the chapters, and everything one can choose. */
export function Panel({ p, knows = null, shape: s, open, next, onOpen, onEpisode, onTouch }: { p: Playing; /** The film isn't open, and this much is known of it. What isn't known is left out */ knows?: Known | null; shape: Shape; open: Open; /** The card for the next episode covers its end */ next: boolean; onOpen: (to: Open) => void; onEpisode: (n: number) => void; onTouch: () => void }) {
  const calm = useCalm(), large = useLarge(), { pad, panel: r } = s, f = p.film, lists: Open | null = f?.episode != null && (!knows || knows.list) ? 'episodes' : parts(p) ? 'chapters' : null, edge = 16, bottom = next ? (large ? 300 : 170) : Math.max(44, s.edge.bottom + 10);
  // A tablet is too wide for one line of text
  const col = pad ? { width: '100%', maxWidth: 720, alignSelf: 'center' } as const : null;
  const head = f && <>
    <View style={[{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: 8 }, col]}><T kind="name" accessibilityRole="header" numberOfLines={2} style={{ fontSize: pad ? 28 : 25, lineHeight: pad ? 34 : 29, letterSpacing: -0.8 }}>{f.name}</T><T kind="small" tone="label2" num style={{ marginTop: 3 }}>{under(p)}</T></View>
    <View style={[{ flexDirection: 'row', alignItems: large ? 'flex-start' : 'center', gap: 10, paddingHorizontal: edge, paddingTop: 8, paddingBottom: 10 }, col]}>
      <View style={{ flex: 1 }}>{knows && !lists && !knows.tongues ? null : lists ? <Halves label="Under the picture" items={[[lists, lists === 'episodes' ? 'Episodes' : 'Chapters'], ['sound', 'Subtitles, sound']]} value={open} onChange={onOpen} /> : <T kind="name" accessibilityRole="header" style={{ marginLeft: 4, fontSize: 18, lineHeight: 23 }}>Sound and subtitles</T>}</View>
    </View>
  </>;
  // With very large text the title and the two tabs would leave no room for what one chooses, so they go up with it
  const box = { edge, top: 4, bottom, head: large ? head : null };
  return (
    <Animated.View style={[{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, backgroundColor: PAGE, overflow: 'hidden' }]}>
      {f && <>
        {!large && head}
        <Within col={col}>
          {lists === 'episodes' && open === 'episodes' ? <Episodes key={`${f.titleId}-${f.season}`} film={f} at={Math.floor(p.at / 15) * 15} {...box} onEpisode={onEpisode} />
            : lists === 'chapters' && open === 'chapters' ? <Chapters film={f} at={p.at} {...box} onJump={(to) => { p.jump(to); onTouch(); }} />
              : <Choices p={p} film={f} sure={!knows} {...box} onTouch={onTouch} />}
        </Within>
        {/* It comes softly, but nothing around the glass may fade: so a cover goes away over it */}
        {!calm && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: PAGE, opacity: 0, animationName: { from: { opacity: 1 }, to: { opacity: 0 } }, animationDuration: 260 }]} />}
      </>}
    </Animated.View>
  );
}
const Within = ({ col, children }: { col: object | null; children: ReactNode }) => <View style={[{ flex: 1 }, col]}>{children}</View>;
/** What every list in it needs to know */
export interface Box { edge: number; top: number; bottom: number; /** What goes up with the list, with very large text */ head?: ReactNode }
