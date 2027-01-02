import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import { View } from 'react-native';
import { once } from '@/api/once';
import type { TitlePage } from '@/api/types';
import { Empty, Page } from '@/kit';
import { DROID } from '@/kit/Droid';
import { T } from '@/look';
import { More } from '@/phone/parts/More';
import { FromDatabase, Old } from './data';
import { Covers } from './results';

/** What a row began, with all of it: the same titles in the same order, and then the rest. under: one line below its name. soon, plain, places: as in the row. */
export function Whole({ title, under, of: found, soon, plain, places }: { title: string; under?: string; of: UseInfiniteQueryResult<InfiniteData<TitlePage>>; soon?: boolean; plain?: boolean; places?: boolean }) {
  const pages = found.data?.pages, all = once(pages);
  return (
    <Page title={title} large wide onRefresh={() => found.refetch()}>
      <Old since={pages?.[0]?.oldSince} />
      <FromDatabase like="covers" of={{ data: pages, error: found.error, refetch: found.refetch }}>
        {() => (all.length ? (
          <>
            {!!under && <T kind={DROID ? 'body' : 'small'} tone="label2" style={{ marginHorizontal: 4, marginTop: DROID ? -6 : 0, marginBottom: 14 }}>{under}</T>}
            <Covers of={all} soon={soon} plain={plain} places={places} />
            <More of={found} />
          </>
        ) : <Empty icon="discover" title="Nothing to show yet">The movie database gave an empty list. Try again in a while.</Empty>)}
      </FromDatabase>
    </Page>
  );
}
