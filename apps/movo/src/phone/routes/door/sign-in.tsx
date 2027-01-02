import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Keyboard, View } from 'react-native';
import { ApiProblem, problem } from '@/api/client';
import { door, signIn } from '@/api/door';
import { useSession } from '@/api/session';
import { useTvLink } from '@/api/tv-link';
import { Button, Field, useNext } from '@/kit';
import { haptic } from '@/look';
import { useBesideCovers } from '../../door/Covers';
import { Lost } from '../../door/Lost';
import { Aside, Door, useDoor } from '../../door/parts';

const silent = (e: unknown) => e instanceof ApiProblem && e.code === 'offline';

export default function SignIn() {
  const { base } = useSession(), { to } = useDoor(), [name, setName] = useState(''), [password, setPassword] = useState(''), [bad, setBad] = useState(0), next = useNext(), tv = useTvLink(), beside = useBesideCovers();
  const at = useQuery({ queryKey: ['session', base], queryFn: door, retry: false });
  // When it works, the app goes on by itself: the door is only there for people who aren't signed in
  const go = useMutation({ mutationFn: () => signIn(name.trim(), password), onError: (e) => { const code = e instanceof ApiProblem ? e.code : ''; haptic.wrong(); setPassword(''); if (code === 'wrong') setBad(bad + 1); /* The second time a new password helps more than another try, and the keyboard would cover the way to it */ if (code === 'wait' || bad) Keyboard.dismiss(); else if (!silent(e)) setTimeout(next.go, 60); } });
  const ready = !!name.trim() && !!password, enter = () => { if (ready && !go.isPending) go.mutate(); }, stop = go.error instanceof ApiProblem && go.error.code === 'wait', twice = bad > 1, onName = problem(go.error, 'name');
  if (base && (silent(at.error) || silent(go.error))) return <Lost base={base} onBack={() => { go.reset(); void at.refetch(); }} />;
  const wrong = !go.error || onName ? undefined : twice && !stop ? 'Still not right. You can choose a new password.' : go.error.message, forgot = () => to('forgot', 'sign', { name: name.trim() });
  return (
    <Door title="Sign in" text={`Use the name and password you have in movo.${at.data?.jellyfin ? ' Your Jellyfin name works too, if you joined with it.' : ''}${tv && (!tv.base || tv.base === base) ? ' Then you can let the TV in.' : ''}`}
      foot={<Button main big wide busy={go.isPending} disabled={!ready} onPress={enter}>{go.isPending ? 'Signing in' : 'Sign in'}</Button>}
      links={<><Aside strong={twice} onPress={forgot}>{twice ? 'Choose a new password' : 'Forgot the password'}</Aside><View style={{ marginTop: beside ? 0 : 8 }}><Aside onPress={() => to('find')}>Use another movo</Aside></View></>}>
      <Field first label="Name or email" value={name} onChange={setName} auto="name" go="next" onGo={next.go} error={onName} />
      <Field ref={next.ref} label="Password" value={password} onChange={setPassword} auto="password" secret go="go" onGo={enter} error={wrong} />
    </Door>
  );
}
