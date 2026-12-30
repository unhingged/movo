import { problem } from '../../api/client';
import type { SubtitleChange } from '../../api/types';
import { ago, Button, Empty, Load, Note, Page, Poster, useToast } from '../../kit';
import { useHistory, useUndo } from './api';
import { lower } from './words';
import './pieces';

export default function History() {
  const all = useHistory(), pages = all.data?.pages, toast = useToast(), { turn } = useUndo();
  const back = (c: SubtitleChange) => turn.mutate({ id: c.id, way: 'undo' }, { onSuccess: () => toast("It's the way it was before", () => turn.mutate({ id: c.id, way: 'again' })) });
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
                    {c.canUndo && !c.undone && <Button label={`Undo: ${c.title.name}, ${lower(c.text)}`} disabled={turn.isPending} onClick={() => back(c)}>Undo</Button>}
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
