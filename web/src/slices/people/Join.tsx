import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, problem } from '../../api/client';
import { useMe } from '../../api/me';
import type { InviteOffer, JoinedView, NameIsFree } from '../../api/types';
import { Button, Field, Load, Note, useToast } from '../../kit';
import { cameIn, secretHere, useDoor } from './api';
import { backTo, Front } from './Front';
import { atLeast8, Secret } from './password';

export default function Join() {
  const [secret] = useState(secretHere);
  const offer = useQuery({ queryKey: ['invite', secret], queryFn: () => api<InviteOffer>('POST', '/invites/open', { secret }), staleTime: Infinity, gcTime: 0 });
  return (
    <Front title="Join">
      <Load of={offer}>{(o) => (o.state === 'open' ? <Form offer={o} secret={secret} again={() => void offer.refetch()} /> : (
        <>
          <h1>This invite has run out</h1>
          <p>An invite link works once, for seven days. Ask whoever sent it to you for a new one.</p>
          <div className="me-foot"><Button big wide to="/signin">Sign in instead</Button></div>
        </>
      ))}</Load>
    </Front>
  );
}

const ADDRESS = /^[^\s@]+@([a-z0-9-]+\.)+[a-z]{2,}$/i;

function Form({ offer: o, secret, again }: { offer: InviteOffer; secret: string; again: () => void }) {
  const [jellyfin, setJellyfin] = useState(false), [name, setName] = useState(''), [password, setPassword] = useState(''), [email, setEmail] = useState(o.email ?? '');
  const { data: me } = useMe(), door = useDoor().data, form = useRef<HTMLFormElement>(null), navigate = useNavigate(), toast = useToast(), mail = email.trim();
  const join = useMutation({
    mutationFn: () => api<JoinedView>('POST', '/invites/join', { secret, jellyfin, name, password, email: mail || null }),
    onSuccess: async ({ person, new: fresh }) => {
      await cameIn();
      void navigate('/', { replace: true });
      toast(fresh ? `You're in, ${person.name}` : `${person.name}, you already had an account here. The invite is still good.`);
    },
    onError: (e) => {
      if (problem(e, 'name')) backTo(form.current, 'username');
      if (problem(e, 'email')) backTo(form.current, 'email');
      if (problem(e, 'password')) backTo(form.current, jellyfin ? 'current-password' : 'new-password');
      // Somebody else was faster, or it was turned off while this page was open
      if ('code' in e && e.code === 'invite') again();
    },
  });
  const free = useFree(secret, jellyfin ? '' : name.trim(), ADDRESS.test(mail) ? mail : '', !join.isPending && !join.isSuccess), taken = !free.name, used = !free.email;
  const ready = !!name.trim() && !taken && !used && (!mail || ADDRESS.test(mail)) && (jellyfin ? !!password : password.length >= 8);
  const turn = () => { setJellyfin(!jellyfin); setName(''); setPassword(''); join.reset(); };
  return (
    <form ref={form} noValidate onSubmit={(e) => { e.preventDefault(); if (ready && !join.isPending) join.mutate(); }}>
      <h1>{o.by ?? 'Whoever runs movo'} invites you to movo</h1>
      <p>Find a movie or a series, ask for it, and hear when it's ready to watch.</p>
      {me?.person && <Note title={`You're signed in as ${me.person.name}`}>Joining makes another account, and signs {me.person.name} out on this device.</Note>}
      {problem(join.error) && <Note tone="fail" title={problem(join.error)} />}
      {jellyfin ? (
        <>
          <Field label="Jellyfin name" value={name} onChange={setName} auto="username" error={problem(join.error, 'name')} />
          <Secret label="Jellyfin password" value={password} onChange={setPassword} error={problem(join.error, 'password')} help="Jellyfin checks it. movo doesn't keep it." />
        </>
      ) : (
        <>
          <Field label="Your name" value={name} onChange={setName} auto="username" error={taken ? 'Somebody here already has this name. Choose another one.' : problem(join.error, 'name')} help="The household sees it on your requests." />
          <Secret fresh label="Choose a password" value={password} onChange={setPassword} error={problem(join.error, 'password')} help={atLeast8(password)} />
        </>
      )}
      {door?.email && <Field label="Email, if you like" value={email} onChange={setEmail} type="email" mode="email" auto="email" hint="you@example.com" error={used ? 'Somebody here already uses this address.' : mail.length > 5 && /\s|@.*@/.test(mail) ? "This isn't an email address yet." : problem(join.error, 'email')} help={jellyfin ? 'To hear when something is ready.' : 'To hear when something is ready, and to choose a new password if you forget this one.'} />}
      <div className="me-foot">
        <Button main big wide submit busy={join.isPending} disabled={!ready}>{jellyfin ? 'Join' : 'Create account'}</Button>
        {(door?.jellyfin || jellyfin) && <Button big wide onClick={turn}>{jellyfin ? 'Make a movo account instead' : 'Use a Jellyfin account instead'}</Button>}
      </div>
      {HELD && <InApp />}
    </form>
  );
}

/** A phone or a tablet. An iPad calls itself a Mac, and only its screen can be touched. */
const HELD = /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Hands this link to the app. A page can't know whether the app is there, and without it nothing happens. So the page stays as it is, and says so. */
function InApp() {
  const [still, setStill] = useState(false), wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    // The app came up over the page
    const left = () => clearTimeout(wait.current);
    document.addEventListener('visibilitychange', left);
    return () => { left(); document.removeEventListener('visibilitychange', left); };
  }, []);
  const press = () => { clearTimeout(wait.current); wait.current = setTimeout(() => setStill(true), 2000); };
  return <p className="me-inapp" role="status">{still ? "Nothing happened? Then the app isn't on this device. You can join right here." : 'Do you have the movo app?'} <a href={`movo://join?link=${encodeURIComponent(location.href)}`} onClick={press}>Open in the app</a></p>;
}

/** Whether nobody here has this name and address yet, asked once somebody stops typing for a moment. Not once they joined: the invite is used up then. */
function useFree(secret: string, name: string, email: string, on: boolean): NameIsFree {
  const [asked, setAsked] = useState({ name, email });
  useEffect(() => { const t = setTimeout(() => setAsked({ name, email }), 250); return () => clearTimeout(t); }, [name, email]);
  const answer = useQuery({ queryKey: ['invite', 'free', asked], queryFn: () => api<NameIsFree>('POST', '/invites/free', { secret, ...asked }), enabled: on && !!(asked.name || asked.email), retry: false }).data;
  return { name: !answer || !name || asked.name !== name || answer.name, email: !answer || !email || asked.email !== email || answer.email };
}
