import { useMutation } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import { api, queries } from '../../api/client';
import type { IndexerView, ListRefreshed } from '../../api/types';
import { Button, Empty, Group, list, Load, Note, Page, Row, useToast } from '../../kit';
import { agoLow, inTrouble, problem, TROUBLE, useIndexers, useSites } from './api';
import { Lines, useSheets } from './List';
import './indexers.css';

export default function Indexers() {
  const all = useIndexers(), go = useNavigate(), { sheets, open, act } = useSheets(), some = !!all.data?.length;
  // From the overview there is a way back, from the menu there is none
  const back = !!(useLocation().state as { back?: boolean } | null)?.back;
  return (
    <Page title="Indexers" back={back} tools={some && <><Button icon="search" onClick={() => open({ is: 'try' })}>Try a search</Button><Button main icon="plus" label="Add an indexer" onClick={() => open({ is: 'add' })}>Add</Button></>}>
      <Load of={all}>{(l) => (l.length === 0 ? (
        <Empty icon="indexers" title="No indexers yet" action={<Button main onClick={() => open({ is: 'add' })}>Add an indexer</Button>}>An indexer is a site that knows where releases are. movo asks all of yours at once and takes the best one.</Empty>
      ) : (
        <>
          {l.filter(inTrouble).map((x) => <Note key={x.id} tone={TROUBLE[x.trouble!.kind].tone} title={x.trouble!.title} actions={x.trouble!.act && <Button onClick={() => act(x)}>{x.trouble!.act}</Button>}>{x.trouble!.text} {others(l)}</Note>)}
          <Lines of={l} open={(x) => void go(`/indexers/${x.id}`)} />
          <Fresher />
        </>
      ))}</Load>
      {sheets}
    </Page>
  );
}

const others = (all: IndexerView[]) => {
  const rest = all.filter((x) => x.on && !x.trouble && !x.site.notReady).length;
  return rest ? `Your other ${rest === 1 ? 'indexer keeps' : `${rest} indexers keep`} working.` : "movo can't find anything until one works.";
};

/** The public list of sites. Without an address for one there is nothing to say. */
function Fresher() {
  const { list: shelf, sites = [] } = useSites().data ?? {}, toast = useToast();
  const get = useMutation({
    mutationFn: () => api<ListRefreshed>('POST', '/sites/refresh', {}),
    onSuccess: async ({ mended }) => { await queries.invalidateQueries({ queryKey: ['indexers'] }); toast(mended.length ? `${list(mended)} can be read again` : 'The list is up to date'); },
  });
  if (!shelf) return null;
  return (
    <Group>
      <Row icon="refresh" title={get.isPending ? 'Getting the newest list' : shelf.at ? `The list of sites was refreshed ${agoLow(shelf.at)}` : "movo doesn't have the list of sites yet"}
        sub={problem(get.error) ?? `${sites.length} sites. movo gets it from its own public list every day, without an update of movo itself. It takes the whole list, so nobody learns which sites you use.`}
        trail={<Button busy={get.isPending} onClick={() => get.mutate()}>{get.isPending ? 'Checking' : 'Check now'}</Button>} />
    </Group>
  );
}
