import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { api, ApiProblem, problem } from '@/api/client';
import { door, saveNewPassword } from '@/api/door';
import { useSession } from '@/api/session';
import type { PasswordLinkOffer, PasswordLinkState } from '@/api/types';
import { Button, Field, Load, Note, toast } from '@/kit';
import { haptic } from '@/look';
import { Door, useDoor } from '../../door/parts';
import { Strong, weak } from '../../parts/Strong';

const DEAD: Record<Exclude<PasswordLinkState, 'open'>, string> = { used: 'This link was used already', ended: 'This link is too old', gone: "This link doesn't work" };

export default function New() {
  const { secret = '' } = useLocalSearchParams<{ secret?: string }>(), { base } = useSession(), { instead } = useDoor(), mail = useQuery({ queryKey: ['session', base], queryFn: door, retry: false }).data?.email;
  const offer = useQuery({ queryKey: ['new-password', secret], queryFn: () => api<PasswordLinkOffer>('POST', '/password/open', { secret }, { as: null }), staleTime: Infinity, gcTime: 0 });
  return <Load of={offer}>{(o) => (o.state === 'open' ? <Choose secret={secret} name={o.name ?? ''} dead={() => void offer.refetch()} />
    : <Door sign="mail" tone="need" title={DEAD[o.state]} text="A link and its code work once, for 30 minutes. Get a new one." foot={<Button main big wide onPress={() => instead('forgot')}>{mail ? 'Send a new email' : 'Get a new one'}</Button>} more={<Button big wide onPress={() => instead('sign-in')}>Sign in</Button>} />)}</Load>;
}

function Choose({ secret, name, dead }: { secret: string; name: string; dead: () => void }) {
  const [password, setPassword] = useState(''), fine = !weak(password, name);
  // Signing in changes the whole screen, so the words come along
  const save = useMutation({ mutationFn: () => saveNewPassword(secret, password), onSuccess: () => { haptic.done(); toast('The new password is saved'); }, onError: (e) => { haptic.wrong(); if (e instanceof ApiProblem && e.code === 'link') dead(); } });
  const go = () => { if (fine && !save.isPending) save.mutate(); }, wrong = problem(save.error, 'password');
  return (
    <Door title="Choose a new password" text={`For ${name}. Your other devices are signed out, in case somebody else knew the old one.`} foot={<Button main big wide busy={save.isPending} disabled={!fine} onPress={go}>{save.isPending ? 'Saving' : 'Save and sign in'}</Button>}>
      {problem(save.error) && <Note tone="fail" title={problem(save.error)!} />}
      <Field first secret label="New password" value={password} onChange={(v) => { setPassword(v); if (save.isError) save.reset(); }} auto="new" go="go" onGo={go} error={wrong} />
      {!wrong && <Strong password={password} name={name} />}
    </Door>
  );
}
