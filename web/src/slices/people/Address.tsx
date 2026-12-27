import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiProblem, problem, queries } from '../../api/client';
import type { SaveHome, ServerView } from '../../api/types';
import { Button, Field, Note } from '../../kit';
import './people.css';

/** The slot "home-address": the address at home, typed. movo only learns it by itself when somebody opens it there. Not a form of its own, because a sheet is one already. */
export default function Address({ onKnown }: { onKnown?: () => void }) {
  const [address, setAddress] = useState(''), typed = address.trim();
  const save = useMutation({
    mutationFn: (anyway: boolean) => api<ServerView>('PUT', '/server/home', { address: typed, anyway } satisfies SaveHome),
    onSuccess: () => { void queries.invalidateQueries({ queryKey: ['settings'] }); onKnown?.(); },
  });
  const silent = save.error instanceof ApiProblem && save.error.code === 'unreachable', go = () => { if (typed && !save.isPending) save.mutate(false); };
  return (
    <div className="ad-where" onKeyDown={(e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); go(); } }}>
      {problem(save.error) && <Note tone="fail" title={problem(save.error)} />}
      <Field label="This computer's address at home" value={address} onChange={(a) => { setAddress(a); save.reset(); }} mode="url" hint={`http://192.168.1.20:${location.port || '6686'}`} error={problem(save.error, 'address')}
        help="On a Mac it's in System Settings, under Network, in the details of your connection. On Windows, type ipconfig in a terminal and take the IPv4 address. On Linux, type hostname -I and take the first one." />
      <div className="acts"><Button main busy={save.isPending} disabled={!typed} onClick={go}>Use this address</Button>{silent && <Button busy={save.isPending} onClick={() => save.mutate(true)}>Use it anyway</Button>}</div>
    </div>
  );
}
