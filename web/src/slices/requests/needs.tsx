import { runs, useMe } from '../../api/me';
import { Button, say } from '../../kit';
import type { Need } from '../../slice';
import { requestPath, useStuck } from './api';
import { WRONG } from './words';

/** What somebody said is wrong with a title, and requests movo can't get on with by itself. */
export function useRequestNeeds(): Need[] {
  const n = useStuck(runs(useMe().data?.person)).data;
  return [
    ...(n?.wrong ?? []).map((w): Need => ({ id: `wrong-${w.id}`, order: 100, tone: 'need', icon: 'warn', title: `${w.titleName}: ${WRONG[w.kind][0].toLowerCase()}`, text: w.kind === 'other' ? `${w.by.name} says so. One press puts it right.` : `${w.by.name} says so. movo can look for another copy.`, acts: w.kind === 'other' ? <Button to={`/checks?title=${encodeURIComponent(w.titleId)}`} label={`Say what ${w.titleName} is`}>Say what it is</Button> : <Button to={`/title/${w.titleId}`} label={`Look at ${w.titleName}`}>Look</Button> })),
    ...(n?.stuck ?? []).map((r): Need => ({ id: r.id, order: 120, poster: { id: r.titleId, name: r.titleName }, title: `${r.titleName}: ${say(r).text.toLowerCase()}`, text: r.stuck!.text, acts: <Button to={requestPath(r.id)} label={`See options for ${r.titleName}`}>See options</Button>, requestIds: [r.id] })),
  ];
}
