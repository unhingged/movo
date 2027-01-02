import { Redirect } from 'expo-router';
import { useState } from 'react';
import { problem } from '@/api/client';
import { Button, Field, Note, useNext } from '@/kit';
import { joining } from '../../door/joining';
import { useJoin } from '../../door/join';
import { Door } from '../../door/parts';

export default function Jellyfin() {
  const [name, setName] = useState(''), [password, setPassword] = useState(''), next = useNext(), go = useJoin(true, () => { setPassword(''); setTimeout(next.go, 60); }), ready = !!name.trim() && !!password, enter = () => { if (ready && !go.isPending) go.mutate({ name: name.trim(), password, email: joining.email || null }); };
  if (!joining.secret) return <Redirect href="/door" />;
  return (
    <Door title="Your Jellyfin account" text="movo asks Jellyfin if it's you. It doesn't keep the password." foot={<Button main big wide busy={go.isPending} disabled={!ready} onPress={enter}>{go.isPending ? 'Asking Jellyfin' : 'Join with Jellyfin'}</Button>}>
      {problem(go.error, 'email') && <Note tone="fail" title={problem(go.error, 'email')!} />}
      <Field first label="Name in Jellyfin" value={name} onChange={setName} auto="name" go="next" onGo={next.go} error={problem(go.error, 'name')} />
      <Field ref={next.ref} secret label="Password in Jellyfin" value={password} onChange={setPassword} auto="password" go="go" onGo={enter} error={problem(go.error, 'password') ?? problem(go.error)} />
    </Door>
  );
}
