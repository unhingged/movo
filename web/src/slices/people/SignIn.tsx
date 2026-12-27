import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { api, problem } from '../../api/client';
import { useMe } from '../../api/me';
import type { PersonView } from '../../api/types';
import { Button, Field, Load, Note } from '../../kit';
import { boss, cameIn, useDoor, useSetup } from './api';
import { AskSheet } from './AskSheet';
import { backTo, Front } from './Front';
import { Secret } from './password';

/** App shows this page to whoever isn't signed in, and leads on when they are. */
export default function SignIn() {
  const me = useMe().data, setup = useSetup(me?.setupDone === false), door = useDoor(), navigate = useNavigate(), form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(''), [password, setPassword] = useState(''), [jellyfin, setJellyfin] = useState(false), [ask, setAsk] = useState(false);
  const go = useMutation({ mutationFn: () => api<PersonView>('POST', '/session', { name, password }), onSuccess: cameIn, onError: () => backTo(form.current, 'current-password') });
  // Nobody could sign in yet
  if (setup.data?.hasOwner === false) return <Navigate to="/setup" replace />;
  const ready = !!name.trim() && !!password, turn = () => { setJellyfin(!jellyfin); go.reset(); };
  return (
    <Front title="Sign in">
      <Load of={door}>{(d) => (
        <form ref={form} noValidate onSubmit={(e) => { e.preventDefault(); if (ready && !go.isPending) go.mutate(); }}>
          <h1>Sign in</h1>
          <p>{jellyfin ? 'Use the name and password you have in Jellyfin.' : `This is ${boss(d)}'s server.`}</p>
          {problem(go.error) && <Note tone="fail" title={problem(go.error)} />}
          <Field label={d.email && !jellyfin ? 'Name or email' : 'Name'} value={name} onChange={setName} auto="username" />
          <Secret label="Password" value={password} onChange={setPassword} error={problem(go.error, 'password')} />
          <div className="me-foot">
            <Button main big wide submit busy={go.isPending} disabled={!ready}>Sign in</Button>
            {(d.jellyfin || jellyfin) && <Button big wide onClick={turn}>{jellyfin ? 'Use a movo account instead' : 'Use a Jellyfin account instead'}</Button>}
            <Button plain wide onClick={() => (d.email ? void navigate('/forgot', { state: { name: name.trim() } }) : setAsk(true))}>Forgot the password</Button>
          </div>
        </form>
      )}</Load>
      {ask && <AskSheet onClose={() => setAsk(false)} />}
    </Front>
  );
}
