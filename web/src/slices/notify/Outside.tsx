import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiProblem, problem } from '../../api/client';
import type { OutsideWay, ServerView } from '../../api/types';
import { Button, Field, Note, Seg, Sheet, useToast } from '../../kit';
import { askAgain, bare, keepServer } from './api';

const FITS = { domain: /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+\/?$/i, tailscale: /^(https:\/\/)?[a-z0-9-]+\.[a-z0-9-]+\.ts\.net\/?$/i };

export function Outside({ home, onClose }: { home: string; onClose: () => void }) {
  const [way, setWay] = useState<OutsideWay>('tailscale'), [address, setAddress] = useState(''), toast = useToast();
  const on = useMutation({
    mutationFn: (anyway: boolean) => api<ServerView>('PUT', '/server/outside', { way, address: address.trim().replace(/\/$/, ''), anyway }),
    onSuccess: (now) => { keepServer(now); void askAgain(['settings', 'history']); onClose(); toast(now.outside ? 'movo answers from outside' : 'Turned on'); },
  });
  const port = home.match(/:(\d+)$/)?.[1] ?? '6686', typed = address.trim(), fits = FITS[way].test(typed), domain = way === 'domain', silent = on.error instanceof ApiProblem && on.error.code === 'unreachable';
  return (
    <Sheet title="Reach movo from outside" size="m" onClose={onClose} main={{ label: on.isPending ? 'Checking' : 'Check and turn on', onClick: () => on.mutate(false), busy: on.isPending, disabled: !fits }}>
      <p className="soft">Two ways are safe. Both encrypt everything on the way.</p><br />
      <Seg<OutsideWay> label="Which way" items={[['tailscale', 'Tailscale'], ['domain', 'Your own domain']]} value={way} onChange={(w) => { setWay(w); setAddress(''); on.reset(); }} />
      <div className="su-way" key={way}>
        {domain ? (
          <>
            <p>Best when people shouldn't have to install anything. A proxy is a small program that takes the encrypted calls and passes them to movo.</p>
            <ol className="su-ol">
              <li>Point your domain at your home connection.</li>
              <li>Install a proxy on the server. With Caddy, this is the whole file:<code className="mono su-cmd">{`movo.example.com {\n  reverse_proxy ${bare(home)}\n}`}</code></li>
              <li>On the router, let only port 443 through, to the proxy.</li>
            </ol>
          </>
        ) : (
          <>
            <p>The simplest way. Tailscale makes a private network between your own devices, and nothing is open to the internet.</p>
            <ol className="su-ol">
              <li>Install Tailscale on the server and on each phone that should reach movo.</li>
              <li>Sign in on all of them.</li>
              <li>Copy the server's name from Tailscale to here.</li>
            </ol>
          </>
        )}
        <Field label={domain ? 'Your address' : 'The server\'s name in Tailscale'} hint={domain ? 'https://movo.example.com' : 'home.your-network.ts.net'} mode="url" value={address} onChange={(a) => { setAddress(a); on.reset(); }}
          error={typed.length > 8 && !fits ? (domain ? 'It has to start with https:// and end with your domain.' : 'It ends with .ts.net. You find it in Tailscale, under Machines.') : problem(on.error, 'address')} />
        {silent && <div className="acts"><Button onClick={() => on.mutate(true)}>Turn on anyway</Button></div>}
        {problem(on.error) && <Note tone="fail" title={problem(on.error)} />}
      </div>
      <p className="soft su-fine">Don't open port {port} on the router itself. Without encryption, anyone on the way can read passwords.</p>
    </Sheet>
  );
}
