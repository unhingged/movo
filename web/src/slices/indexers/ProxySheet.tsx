import { useState } from 'react';
import type { IndexerView, ProxyKind } from '../../api/types';
import { Field, Seg, Sheet, useToast } from '../../kit';
import { read } from './SignIn';
import { At, BLANK, Failed, Steps, useTest } from './Steps';

/** A server in between, for one site only. */
export function ProxySheet({ of: x, onClose }: { of: IndexerView; onClose: () => void }) {
  const [kind, setKind] = useState<ProxyKind | ''>(x.proxy?.kind ?? ''), [typed, setTyped] = useState({ ...BLANK, address: x.proxy?.address ?? '', user: x.proxy?.user ?? '' });
  const test = useTest(typed), toast = useToast();
  const save = async () => {
    const r = await test.run(`/indexers/${x.id}/proxy`, kind ? { kind, address: typed.address, user: typed.user || null, password: typed.password || null } : { kind: null, address: null, user: null, password: null });
    if (!r?.indexer) return;
    onClose();
    toast(kind ? `movo reaches ${x.name} through the proxy` : `movo reaches ${x.name} directly`);
  };
  return (
    <Sheet title="Proxy" onClose={onClose} main={{ label: test.busy ? 'Testing' : kind ? 'Test and save' : 'Save', onClick: () => void save(), busy: test.busy, disabled: kind ? !read(`http://${typed.address.replace(/^\w+:\/\//, '')}`) || !typed.address.trim() : !x.proxy }}>
      <div className="si-form">
        <p className="soft co-gap">A proxy is a server between movo and a site. The site then sees its address, not yours. Only {x.name} goes through it. Most homes don't need one.</p>
        <div className="co-gap"><Seg label="Kind of proxy" items={[['', 'None'], ['http', 'HTTP'], ['socks5', 'SOCKS5']]} value={kind} onChange={(k) => { setKind(k); test.clear(); }} /></div>
        {kind && (
          <>
            <At name="address"><Field label="Address" value={typed.address} onChange={(address) => setTyped({ ...typed, address })} hint="192.168.1.30:1080" error={test.bad('address')} /></At>
            <Field label="Name, if it needs one" value={typed.user} onChange={(user) => setTyped({ ...typed, user })} />
            <Field label="Password, if it needs one" type="password" auto="new-password" hint={x.proxy?.user ? 'Saved. Type a new one to replace it' : undefined} value={typed.password} onChange={(password) => setTyped({ ...typed, password })} />
          </>
        )}
        <Steps of={test} />
        <Failed of={test} />
      </div>
    </Sheet>
  );
}
