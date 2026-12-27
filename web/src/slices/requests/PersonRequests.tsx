import { Group } from '../../kit';
import { useMoving, useNewest } from './api';
import { Moving } from './lines';

/** On a person's page: the newest things they asked for. */
export default function PersonRequests({ personId }: { personId: string }) {
  const some = useMoving(useNewest(personId).data ?? []);
  return some.length ? <Group head="Asked for">{some.map((r) => <Moving key={r.id} of={r} />)}</Group> : null;
}
