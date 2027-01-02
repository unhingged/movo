import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import { useRef, type ReactNode } from 'react';
import { View } from 'react-native';
import { problem } from '@/api/client';
import { Button, Note } from '@/kit';

/** The end of a list. While more is to come it never gets lower than it was: when a note goes away or a button becomes a sign, the list would get shorter, and the place where somebody is would slide down. pages: with the next one it begins anew. */
export function End({ more, pages, children }: { more: boolean; pages: number; children: ReactNode }) {
  const was = useRef({ pages, high: 0 });
  if (was.current.pages !== pages) was.current = { pages, high: 0 };
  return <View onLayout={(e) => { was.current.high = Math.max(was.current.high, e.nativeEvent.layout.height); }} style={more ? { minHeight: was.current.high } : undefined}>{children}</View>;
}

/** Under a list that has more: the button for it, and why it didn't come. asking: the list itself is being looked for, so there is nothing to add to yet. says: whether it may say what went wrong, when the page says it already. */
export function More<X>({ of: q, asking, says = true }: { of: UseInfiniteQueryResult<InfiniteData<X>>; asking?: boolean; says?: boolean }) {
  const on = q.hasNextPage && !asking;
  return (
    <End more={on} pages={q.data?.pages.length ?? 0}>
      {on && <View style={{ marginTop: 22, alignItems: 'center' }}><Button busy={q.isFetchingNextPage} onPress={() => void q.fetchNextPage()} style={{ alignSelf: 'center' }}>Show more</Button></View>}
      {!!q.error && says && <View style={{ marginTop: on ? 18 : 22 }}><Note tone="fail" title="More didn't load" actions={on ? undefined : <Button onPress={() => void q.refetch()}>Try again</Button>}>{problem(q.error)}</Note></View>}
    </End>
  );
}
