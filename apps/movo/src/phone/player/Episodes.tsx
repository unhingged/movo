import { memo, useRef } from 'react';
import { ScrollView, View, type ScrollViewInstance } from 'react-native';
import { useAskFor } from '@/api/requests';
import type { PlayStart } from '@/api/types';
import { wentWrong, Wide } from '@/kit';
import { CORNER, T } from '@/look';
import { Lone } from './Halves';
import type { Box } from './Panel';
import { Part } from './rows';
import { useSeason } from './season';

/** The episodes of this season that are here, with the one that is on. What is missing can be asked for right here. */
export const Episodes = memo(function Episodes({ film: f, at, edge, top, bottom, head, onEpisode }: { film: PlayStart; at: number; onEpisode: (n: number) => void } & Box) {
  const { list, after } = useSeason(f, at), scroll = useRef<ScrollViewInstance>(null), went = useRef(false);
  return (
    <ScrollView ref={scroll} contentContainerStyle={{ paddingHorizontal: edge - 7, paddingTop: top, paddingBottom: bottom, gap: 4 }} showsVerticalScrollIndicator={false}>
      {head && <View style={{ marginHorizontal: 7 - edge }}>{head}</View>}
      {list.map((e) => (
        // The one that is on stands in the list with the one before it
        <View key={e.n} onLayout={(l) => { if (e.now && !head && !went.current) { went.current = true; scroll.current?.scrollTo({ y: Math.max(0, top + l.nativeEvent.layout.y - l.nativeEvent.layout.height - 12), animated: false }); } }}>
          <Part name={e.name} says={e.says} label={e.label} now={e.now} seen={e.seen} far={e.far} onPress={() => onEpisode(e.n)} picture={<Wide id={f.titleId} season={f.season!} episode={e.n} little style={{ width: 112, height: 63, borderRadius: CORNER.wide(10) }} />} />
        </View>
      ))}
      {after && <AskOn titleId={f.titleId} {...after} />}
    </ScrollView>
  );
});

function AskOn({ titleId, season, asked, may }: { titleId: string; season: number; asked: boolean; may: boolean }) {
  const ask = useAskFor(), sent = asked || ask.isSuccess;
  const send = (): void => void ask.mutateAsync({ ask: { titleId, seasons: [season], episodes: null, qualityId: null }, done: () => {} }).catch((e) => wentWrong(e, "That didn't work", send));
  if (!sent && !may) return null;
  return (
    <View style={{ marginTop: 8, marginHorizontal: 7, padding: 16, borderRadius: CORNER.card(20), backgroundColor: 'rgba(255,255,255,.07)', gap: 12 }}>
      <T kind="small" tone="label2"><T kind="smallStrong">{`Season ${season} isn't here yet.`}</T>{sent ? ' You asked for it.' : ' Ask now, and it may be here when you get there.'}</T>
      {!sent && <View style={{ alignSelf: 'flex-start' }}><Lone icon="plus" busy={ask.isPending} onPress={send}>{`Ask for season ${season}`}</Lone></View>}
    </View>
  );
}
