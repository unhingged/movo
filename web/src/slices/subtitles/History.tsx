import { problem } from '../../api/client';
import { ago, Button, Empty, Load, Note, Page, Poster } from '../../kit';
import { useHistory, useUndo } from './api';
import { lower } from './words';
import './pieces';

/** canUndo is only about the first way. movo keeps what was there before for 30 days, and that long it can also be done again. */
const KEEPS = 30 * 86_400_000;

export default function History() {
  const all = useHistory(), pages = all.data?.pages, { turn } = useUndo();
  return (
    <Page title="What happened">
      <Load of={{ data: pages, error: all.error, refetch: all.refetch }}>
        {(shown) => {
          const l = shown.flatMap((p) => p.changes);
          if (!l.length) return <Empty look="room" icon="list" title="Nothing yet">Every change movo or somebody here makes to subtitles is written down here.</Empty>;
          return (
            <>
              <p className="me-text sb-calm">Every change to subtitles. Each one can be taken back.</p>
              {problem(turn.error) && <Note tone="fail" title={problem(turn.error)} />}
              <ol className="sb-log rows">
                {l.map((c) => (
                  <li key={c.id} data-k={c.id} className={c.undone ? 'undone' : ''}>
                    <Poster id={c.title.id} title={c.title.name} size="s" quiet />
                    <div><b>{c.title.name}{c.episode ? `, episode ${c.episode}` : ''}</b><small>{`${c.text}${c.by ? `, by ${c.by.name}` : ''}`}</small></div>
                    <time dateTime={c.at}>{c.undone ? 'Taken back' : ago(c.at)}</time>
                    {(c.canUndo || (c.undone && Date.now() - Date.parse(c.at) < KEEPS)) && <Button label={`${c.undone ? 'Do again' : 'Undo'}: ${c.title.name}, ${lower(c.text)}`} disabled={turn.isPending} onClick={() => turn.mutate(c)}>{c.undone ? 'Do again' : 'Undo'}</Button>}
                  </li>
                ))}
              </ol>
              {all.hasNextPage && <div className="me-next"><Button busy={all.isFetchingNextPage} onClick={() => void all.fetchNextPage()}>Show more</Button></div>}
            </>
          );
        }}
      </Load>
    </Page>
  );
}
