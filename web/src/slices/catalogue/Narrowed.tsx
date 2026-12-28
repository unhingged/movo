import type { ReactNode } from 'react';
import { problem } from '../../api/client';
import type { TitleCard } from '../../api/types';
import { Button, Empty, many, Note } from '../../kit';
import { useFind, type Narrow } from './api';
import { Card, FromDatabase, Old } from './pieces';

interface NarrowedProps {
  by: Narrow;
  head: string;
  /** Best rated first. Otherwise most popular first. */
  best: boolean;
  tools?: ReactNode;
  card?: (t: TitleCard) => ReactNode;
  onClear: () => void;
}

/** A genre, or whatever else the filters leave. */
export function Narrowed({ by, head, best, tools, card = (t) => <Card key={t.id} of={t} />, onClear }: NarrowedProps) {
  const found = useFind(by, best), pages = found.data?.pages, titles = [...new Map((pages ?? []).flatMap((p) => p.titles).map((t) => [t.id, t])).values()];
  return (
    <section className={`me-sec ${tools ? 'se-genre' : ''}`}>
      <Old since={pages?.[0]?.oldSince} />
      {(tools || titles.length > 0) && <header><h2>{head}</h2>{pages && <span className="soft" role="status">{many(pages[0]!.total, 'title')}, {best ? 'best rated' : 'most popular'} first</span>}{tools}</header>}
      <FromDatabase of={{ data: pages, error: found.error, refetch: found.refetch }}>
        {() => (titles.length ? (
          <>
            <div className="shelf">{titles.map(card)}</div>
            {found.hasNextPage && <div className="me-next"><Button busy={found.isFetchingNextPage} onClick={() => void found.fetchNextPage()}>Show more</Button></div>}
            {found.error && <Note tone="fail" title="More didn't load">{problem(found.error)}</Note>}
          </>
        ) : <Empty icon="filter" title="Nothing fits these filters" action={<Button onClick={onClear}>Show everything</Button>}>{tools ? 'Try another year or rating.' : 'Try another genre, or show everything.'}</Empty>)}
      </FromDatabase>
    </section>
  );
}
