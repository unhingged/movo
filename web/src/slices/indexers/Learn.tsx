import { useMutation } from '@tanstack/react-query';
import { api, queries } from '../../api/client';
import type { IndexerView, PageCopyView } from '../../api/types';
import { Button, Code, many, Note } from '../../kit';
import { agoLow, problem, useIndexer } from './api';

/** nCore: movo can sign in, and needs a person's help to learn the search page. On its page, and in its windows too, because during setup no other page opens. */
export function Learn({ of: x, copy, said = false }: { of: IndexerView; copy?: PageCopyView | null; said?: boolean }) {
  // In a window nobody has read its page yet, so the last copy comes from there
  const { page } = useIndexer(x.id);
  const make = useMutation({
    mutationFn: () => api<PageCopyView>('POST', `/indexers/${x.id}/copy`, {}),
    onSettled: () => queries.invalidateQueries({ queryKey: ['indexers'] }),
  });
  const made = make.data ?? copy ?? page.data?.copy;
  return (
    <>
      {!said && <Note title="First on the list to be written">{x.site.notReady}</Note>}
      <div className="si-about">
        <h3>Make a cleaned copy of the search page</h3>
        <p>movo opens the search page once, with your sign-in, and saves a copy on this server. It takes out names, numbers, links with keys and everything else that could point to you. Nobody gets the copy unless you give it to them.</p>
        {made && <p>The last copy is from {agoLow(made.at)}. It has {many(made.results, 'result')}, and movo took out {many(made.removed, 'thing')}. It is at <Code>{made.path}</Code></p>}
        {make.error && <p role="alert">{problem(make.error)}</p>}
        <div className="acts">
          <Button icon="copy" busy={make.isPending} disabled={!!x.trouble} onClick={() => make.mutate()}>{make.isPending ? 'Making the copy' : made ? 'Make a new copy' : 'Make a cleaned copy'}</Button>
          {made && <Button icon="open" href={`/api/indexers/${x.id}/copy`}>Read it</Button>}
        </div>
        {x.trouble && <p>Sign in again first.</p>}
        {made && <p>Read it before you give it to anybody. If you find something of yours in it, don't pass it on.</p>}
      </div>
    </>
  );
}
