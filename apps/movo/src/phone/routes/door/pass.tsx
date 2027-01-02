import { Redirect } from 'expo-router';
import { useState } from 'react';
import { problem } from '@/api/client';
import { Button, Field, Note } from '@/kit';
import { NOUN } from '@/lost/about';
import { joining } from '../../door/joining';
import { useJoin } from '../../door/join';
import { Door } from '../../door/parts';
import { Strong, weak } from '../../parts/Strong';

export default function Pass() {
  const [password, setPassword] = useState(''), go = useJoin(false), fine = !weak(password, joining.name), enter = () => { if (fine && !go.isPending) go.mutate({ name: joining.name, password, email: joining.email || null }); }, wrong = problem(go.error, 'password');
  if (!joining.secret) return <Redirect href="/door" />;
  return (
    <Door title="Choose a password" text={`You need it on a new ${NOUN} or in a browser. This ${NOUN} keeps you signed in.`} foot={<Button main big wide busy={go.isPending} disabled={!fine} onPress={enter}>{go.isPending ? 'Making your account' : 'Make my account'}</Button>}>
      {problem(go.error) && <Note tone="fail" title={problem(go.error)!} />}
      <Field first secret label="Password" value={password} onChange={(v) => { setPassword(v); if (go.isError) go.reset(); }} auto="new" go="go" onGo={enter} error={wrong} />
      {!wrong && <Strong password={password} name={joining.name} />}
    </Door>
  );
}
