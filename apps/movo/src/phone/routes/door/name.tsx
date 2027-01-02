import { useQuery } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { api } from '@/api/client';
import { door } from '@/api/door';
import { EMAIL } from '@/api/people';
import { useSession } from '@/api/session';
import type { NameIsFree } from '@/api/types';
import { Button, Field, useNext } from '@/kit';
import { haptic } from '@/look';
import { joining } from '../../door/joining';
import { Door, useDoor } from '../../door/parts';

export default function Name() {
  const { base } = useSession(), { to } = useDoor(), next = useNext(), [name, setName] = useState(joining.name), [email, setEmail] = useState(joining.email), [tried, setTried] = useState(false), typed = name.trim(), mail = email.trim();
  const at = useQuery({ queryKey: ['session', base], queryFn: door, retry: false }).data, whole = !mail || EMAIL.test(mail), free = useFree(joining.secret, typed, whole ? mail : '');
  // What movo said no to on the page after this one, until somebody changes it
  const no = { name: typed === joining.name ? joining.trouble.name : undefined, email: mail === joining.email ? joining.trouble.email : undefined };
  if (!joining.secret) return <Redirect href="/door" />;
  const ready = !!typed && free.name, on = () => {
    if (!ready) return;
    if (!whole || !free.email) { setTried(true); haptic.wrong(); return; }
    Object.assign(joining, { name: typed, email: mail, trouble: {} }); to('pass', 'invite');
  };
  return (
    <Door title="Who are you?" text="The household sees this name on your requests." foot={<Button main big wide disabled={!ready} onPress={on}>Continue</Button>}>
      <Field first label="Name" value={name} onChange={setName} auto="name" go="next" onGo={next.go} error={!free.name ? `There's already a ${typed} here. Try a nickname.` : no.name} />
      <Field ref={next.ref} label="Email, if you like" value={email} onChange={(v) => { setEmail(v); setTried(false); }} auto="email" hint="name@example.com" go="next" onGo={on} error={!whole && tried ? "This isn't a whole address yet." : !free.email ? 'Somebody here already uses this address.' : no.email}
        help={at?.email === false ? "movo can't send email here yet. It keeps the address for later." : 'To choose a new password by yourself.'} />
    </Door>
  );
}

/** Whether nobody here has this name and address yet, asked once somebody stops typing for a moment. */
function useFree(secret: string, name: string, email: string): NameIsFree {
  const [asked, setAsked] = useState({ name, email });
  useEffect(() => { const t = setTimeout(() => setAsked({ name, email }), 300); return () => clearTimeout(t); }, [name, email]);
  const answer = useQuery({ queryKey: ['invite', 'free', asked], queryFn: () => api<NameIsFree>('POST', '/invites/free', { secret, ...asked }, { as: null }), enabled: !!secret && !!(asked.name || asked.email), retry: false }).data;
  return { name: !answer || !name || asked.name !== name || answer.name, email: !answer || !email || asked.email !== email || answer.email };
}
