import { useLocation, useNavigate } from 'react-router';
import type { IndexerView } from '../../api/types';
import { Button, Empty, Group, Load, Note, Page, Row } from '../../kit';
import { agoLow, credit, inTrouble, num, problem, TROUBLE, useIndexers, useRefresh, useSites } from './api';
import { Lines, useSheets } from './List';
import './indexers.css';

export default function Indexers() {
  const all = useIndexers(), go = useNavigate(), { sheets, open, act } = useSheets(), some = !!all.data?.length;
  // From the overview there is a way back, from the menu there is none
  const back = !!(useLocation().state as { back?: boolean } | null)?.back;
  return (
    <Page title="Indexers" back={back} tools={some && <><Button icon="search" onClick={() => open({ is: 'try' })}>Try a search</Button><Button main icon="plus" label="Add an indexer" onClick={() => open({ is: 'add' })}>Add</Button></>}>
      <Load of={all}>{(l) => (l.length === 0 ? (
        <Empty look="room" icon="indexers" title="No indexers yet" action={<Button main onClick={() => open({ is: 'add' })}>Add an indexer</Button>}>An indexer is a site that knows where releases are. movo asks all of yours at once and takes the best one.</Empty>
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
  const { list: shelf, sites = [] } = useSites().data ?? {}, get = useRefresh();
  if (!shelf) return null;
  const { at } = shelf, why = problem(get.error) ?? shelf.problem;
  return (
    <Group className="si-fresh">
      <Row icon="refresh" title={get.isPending ? 'Getting the newest list' : at ? `The list of sites was refreshed ${agoLow(at)}` : "The list of sites isn't here yet"}
        sub={why ?? (at ? [`${num(sites.length)} sites.`, credit(shelf), 'movo gets the whole list every day, so nobody learns which sites you use.'].filter(Boolean).join(' ') : 'movo is getting it. This takes a moment.')}
        trail={<Button busy={get.isPending} onClick={() => get.mutate()}>{get.isPending ? 'Getting it' : at ? 'Get the newest list' : 'Get it now'}</Button>} />
    </Group>
  );
}
