import type { ReactNode } from 'react';
import { ApiProblem, problem } from '../../api/client';
import type { TitleCard } from '../../api/types';
import { Button, Empty, many, Note } from '../../kit';
import { useFind, type Narrow } from './api';
import { cap, Card, FromDatabase, Old } from './pieces';

interface NarrowedProps {
  by: Narrow;
  head: string;
  /** Best rated first. Otherwise most popular first. */
  best: boolean;
  tools?: ReactNode;
  /** What is chosen, above the titles. The number of titles is the heading then. */
  chips?: ReactNode;
  card?: (t: TitleCard) => ReactNode;
  onClear: () => void;
}

/** A genre, or whatever else the filters leave. */
export function Narrowed({ by, head, best, tools, chips, card = (t) => <Card key={t.id} of={t} />, onClear }: NarrowedProps) {
  const found = useFind(by, best), pages = found.data?.pages, titles = [...new Map((pages ?? []).flatMap((p) => p.titles).map((t) => [t.id, t])).values()];
  const total = pages && many(pages[0]!.total, 'title'), order = `${best ? 'best rated' : 'most popular'} first`;
  const nothing = <Empty look="strip" icon="filter" title="Nothing fits these filters" action={<Button onClick={onClear}>Show everything</Button>}>{tools ? 'Try another year or rating.' : 'Take one away, or show everything.'}</Empty>;
  return (
    <section className={`me-sec ${tools ? 'se-genre' : ''}`}>
      <Old since={pages?.[0]?.oldSince} />
      {chips}
      {(tools || titles.length > 0) && <header><h2>{chips ? total : head}</h2>{pages && <span className="soft" role="status">{chips ? cap(order) : `${total}, ${order}`}</span>}{tools}</header>}
      {!pages && found.error instanceof ApiProblem && found.error.code === 'filter' ? nothing : <FromDatabase of={{ data: pages, error: found.error, refetch: found.refetch }}>
        {() => (titles.length ? (
          <>
            <div className="shelf">{titles.map(card)}</div>
            {found.hasNextPage && <div className="me-next"><Button busy={found.isFetchingNextPage} onClick={() => void found.fetchNextPage()}>Show more</Button></div>}
            {found.error && <Note tone="fail" title="More didn't load">{problem(found.error)}</Note>}
          </>
        ) : nothing)}
      </FromDatabase>}
    </section>
  );
}
