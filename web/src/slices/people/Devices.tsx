import { useMutation } from '@tanstack/react-query';
import { api, problem, queries } from '../../api/client';
import type { SignedInDevice } from '../../api/types';
import { ago, Button, Group, Icon, Note, Row, useToast } from '../../kit';
import { inUse } from './api';

/** Where somebody is signed in. path is where one of them is signed out. */
export function Devices({ devices, path, may }: { devices: SignedInDevice[]; path: `/${string}`; may: boolean }) {
  const toast = useToast(), again = () => queries.invalidateQueries({ queryKey: ['people'] });
  const back = useMutation({ mutationFn: (d: SignedInDevice) => api('POST', `${path}/${d.id}/undo`), onSuccess: again });
  const out = useMutation({ mutationFn: (d: SignedInDevice) => api('DELETE', `${path}/${d.id}`), onSuccess: async (_, d) => { await again(); toast(`${d.name} signed out`, () => back.mutate(d)); } });
  const wrong = problem(out.error) ?? problem(back.error);
  return (
    <>
      <Group head="Devices">
        {devices.length === 0 && <Row icon="phone" title="Not signed in anywhere" />}
        {devices.map((d) => (
          <div key={d.id} className="row" data-k={d.id}>
            <span className="glyph"><Icon name={/\bTV\b/.test(d.name) ? 'tv' : /iPhone|iPad|Android/.test(d.name) ? 'phone' : 'globe'} /></span>
            <span className="body"><b>{d.name}</b><small>{inUse(d) ? 'Now' : ago(d.seenAt)}</small></span>
            {d.here ? <span className="trail">This one</span> : may && <Button busy={out.isPending && out.variables.id === d.id} label={`Sign ${d.name} out`} onClick={() => out.mutate(d)}>Sign out</Button>}
          </div>
        ))}
      </Group>
      {wrong && <Note tone="fail" title={wrong} />}
    </>
  );
}
