import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { api, ApiProblem, problem } from '../../api/client';
import type { NewPasswordDone, PasswordLinkOffer, PasswordLinkState } from '../../api/types';
import { Button, Load, many, Note, useToast } from '../../kit';
import { cameIn, secretHere, useDoor } from './api';
import { AskSheet } from './AskSheet';
import { BackToSignIn } from './Forgot';
import { backTo, Front } from './Front';
import { atLeast8, Secret } from './password';

/** Where the button of an email leads, a link made by hand, and the right code. */
export default function NewPassword() {
  const [secret] = useState(secretHere);
  const offer = useQuery({ queryKey: ['new-password', secret], queryFn: () => api<PasswordLinkOffer>('POST', '/password/open', { secret }), enabled: !!secret, staleTime: Infinity, gcTime: 0 });
  // "This wasn't me" in an email has no secret: it leads to the start of the same road
  if (!secret) return <Navigate to="/forgot" replace />;
  return <Front title="New password"><Load of={offer}>{(o) => (o.state === 'open' ? <Choose name={o.name!} secret={secret} again={() => void offer.refetch()} /> : <Dead state={o.state} />)}</Load></Front>;
}

function Choose({ name, secret, again }: { name: string; secret: string; again: () => void }) {
  const [password, setPassword] = useState(''), form = useRef<HTMLFormElement>(null), navigate = useNavigate(), toast = useToast(), ready = password.length >= 8;
  const save = useMutation({
    mutationFn: () => api<NewPasswordDone>('POST', '/password', { secret, password }),
    onSuccess: async ({ signedOut }) => {
      await cameIn();
      void navigate('/', { replace: true });
      toast(`The password is changed${signedOut ? `, and ${many(signedOut, 'device')} signed out` : ''}`);
    },
    onError: (e) => {
      if (problem(e, 'password')) backTo(form.current, 'new-password');
      // It was used on another device, or its time ran out on this page
      if (e instanceof ApiProblem && e.code === 'link') again();
    },
  });
  return (
    <form ref={form} noValidate onSubmit={(e) => { e.preventDefault(); if (ready && !save.isPending) save.mutate(); }}>
      <h1>Choose a new password</h1>
      <p>For {name}'s account. All other devices are signed out.</p>
      {problem(save.error) && <Note tone="fail" title={problem(save.error)} />}
      <input type="text" autoComplete="username" value={name} readOnly hidden />
      <Secret fresh label="New password" value={password} onChange={setPassword} error={problem(save.error, 'password')} help={atLeast8(password)} />
      <div className="me-foot"><Button main big wide submit busy={save.isPending} disabled={!ready}>Save and sign in</Button></div>
    </form>
  );
}

function Dead({ state }: { state: PasswordLinkState }) {
  const door = useDoor(), [ask, setAsk] = useState(false), navigate = useNavigate();
  return (
    <>
      <h1>This link doesn't work any more</h1>
      <p>{state === 'ended' ? 'It works for 30 minutes, and that time is over.' : 'It works once, and it was used already. Or a newer one was sent.'}</p>
      <div className="me-foot">
        <Load of={door}>{(d) => <Button main big wide onClick={() => (d.email ? void navigate('/forgot') : setAsk(true))}>{d.email ? 'Send another email' : 'Ask for a new link'}</Button>}</Load>
        <BackToSignIn />
      </div>
      {ask && <AskSheet onClose={() => setAsk(false)} />}
    </>
  );
}
