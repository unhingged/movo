import { lazy, Suspense, useSyncExternalStore } from 'react';
import { runs, useMe } from '../../api/me';
import type { IndexerView } from '../../api/types';
import { Button, Go } from '../../kit';
import type { Need } from '../../slice';
import { inTrouble, useIndexers } from './api';

const Mend = lazy(() => import('./Mend'));

/* An indexer that works again takes its line away. While its sheet is open the line stays, or the sheet would go with it */
let open: IndexerView | null = null;
const heard = new Set<() => void>(), listen = (f: () => void) => { heard.add(f); return () => void heard.delete(f); };
const show = (x: IndexerView | null) => { open = x; heard.forEach((f) => f()); };

/** No indexer at all, and each one in trouble. One that only reached its limit goes on by itself. */
export function useIndexerNeeds(): Need[] {
  const on = runs(useMe().data?.person), all = useIndexers().data, kept = useSyncExternalStore(listen, () => open);
  if (!on || !all) return [];
  if (!all.length) return [{ id: 'no-indexer', order: 20, tone: 'need', icon: 'indexers', title: 'No indexer yet', text: 'movo has nowhere to look, so approved requests wait.', acts: <Go to="/indexers" state={{ back: true }} className="b"><span>Add an indexer</span></Go> }];
  // The health page finds the line of the same indexer by this id
  return all.map((x) => (x.id === kept?.id ? kept : x)).filter(inTrouble).map((x) => ({ id: `indexer-${x.id}`, order: 90, tone: 'need', icon: 'indexers', title: x.trouble!.title, text: x.trouble!.text, acts: x.trouble!.act && <Mending of={x} /> }));
}

function Mending({ of: x }: { of: IndexerView }) {
  const now = useSyncExternalStore(listen, () => open);
  return <><Button onClick={() => show(x)}>{x.trouble!.act}</Button>{now?.id === x.id && <Suspense><Mend of={x} onClose={() => show(null)} /></Suspense>}</>;
}
