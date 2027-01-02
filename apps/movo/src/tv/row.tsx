import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { problem } from '@/api/client';
import { once } from '@/api/once';
import { useRow } from '@/api/titles';
import type { TitleCard } from '@/api/types';
import { B } from './stage/B';
import { Cover, FIRST_TEN } from './stage/Cover';
import { Gather, Lined } from './stage/Gather';
import { lines } from './stage/Grid';
import { Broken } from './stage/Hold';
import { Line } from './stage/Line';
import { Strip } from './stage/Nothing';
import { Note } from './stage/Note';
import { pt } from './stage/pt';
import { QuietCovers } from './stage/Quiet';
import { Calm, Room } from './stage/Room';
import { IN_THE_MIDDLE, WALL } from './stage/sizes';

/** The chosen cover of the first line grows up to the name of the page, so that stands a little further off. */
const OVER = 12;

/** A row of Home as a page: the same titles in the same order, and then the rest of them. */
export function RowPage() {
  const { key = '', name = '' } = useLocalSearchParams<{ key: string; name: string }>(), found = useRow(key), pages = found.data?.pages;
  const titles = useMemo(() => once(pages), [pages]), rows = useMemo(() => lines(titles, 6), [titles]), ids = useMemo(() => rows.map((r) => r.map((t) => t.id)), [rows]), more = () => { if (found.hasNextPage && !found.isFetchingNextPage && !found.isFetchNextPageError) void found.fetchNextPage(); };
  if (!pages && found.error) return <Room deep title={name}><Broken error={found.error} again={() => found.refetch()} /></Room>;
  return (
    <Gather lines={ids} total={pages?.[0]?.total} more={more}><Room deep title={name} quiet={pages ? undefined : <View style={{ marginTop: pt(OVER) }}><QuietCovers columns={6} width={130} gap={20} down={WALL} foot={false} /></View>} list={{
      rows, of: (row: TitleCard[]) => row[0]!.id, gap: WALL, end: more,
      after: found.isFetchNextPageError ? <View style={{ marginTop: pt(WALL) }}><Note tone="fail" title="More didn't load" actions={<B onPress={() => void found.fetchNextPage()}>Try again</B>}>{problem(found.error)}</Note></View> : undefined,
      draw: (row: TitleCard[], i) => <Lined n={i}><Calm at={IN_THE_MIDDLE}><Line block={false} full={row.length === 6} align="flex-start" gap={pt(20)}>{row.map((t, k) => <Cover key={t.id} of={t} first={!i && !k} plain={key === 'new'} soon={key === 'soon'} listed={key === 'trending'} place={key === 'trending' && i * 6 + k < FIRST_TEN ? i * 6 + k + 1 : undefined} />)}</Line></Calm></Lined>,
    }}>
      {!pages ? null : titles.length ? <View style={{ height: pt(OVER) }} /> : <View><Strip title="Nothing to show yet">The movie database gave an empty list. Try again in a while.</Strip></View>}
    </Room></Gather>
  );
}
