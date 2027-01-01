import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { api, ApiProblem, problem } from '../../api/client';
import type { PasswordTicket } from '../../api/types';
import { Button, Field, here, Load, Note, pressed } from '../../kit';
import { useDoor } from './api';
import { backTo, Front } from './Front';

export const BackToSignIn = () => <Button plain wide to="/signin">Back to sign in</Button>;

/** A new password, by email or with a code somebody handed over. The answer is the same whether or not there is such an account. */
export default function Forgot() {
  const from = (useLocation().state ?? {}) as { name?: string; code?: boolean }, door = useDoor();
  // Null while the name is asked for, '' for a code that came by hand
  const [who, setWho] = useState<string | null>(from.code ? '' : null), [name, setName] = useState(from.name ?? '');
  return (
    <Front title="New password">
      <Load of={door}>{(d) => (who === null && d.email ? <Who name={name} setName={setName} onSent={setWho} onCode={() => setWho('')} /> : <TypeCode who={who ?? ''} email={d.email} />)}</Load>
    </Front>
  );
}

function Who({ name, setName, onSent, onCode }: { name: string; setName: (name: string) => void; onSent: (who: string) => void; onCode: () => void }) {
  const who = name.trim(), send = useMutation({ mutationFn: () => api('POST', '/password/forgot', { name: who }), onSuccess: () => onSent(who) });
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); if (who && !send.isPending) send.mutate(); }}>
      <h1>Forgot the password?</h1>
      <p>movo sends an email with a code. With it you choose a new one.</p>
      {problem(send.error) && <Note tone="fail" title={problem(send.error)} />}
      <Field label="Name or email" value={name} onChange={setName} auto="username" error={problem(send.error, 'name')} />
      <div className="me-foot">
        <Button main big wide submit busy={send.isPending} disabled={!who}>Send the email</Button>
        <Button big wide onClick={onCode}>I have a code</Button>
        <BackToSignIn />
      </div>
    </form>
  );
}

function TypeCode({ who, email }: { who: string; email: boolean }) {
  const [code, setCode] = useState(''), digits = code.replace(/\D/g, ''), form = useRef<HTMLFormElement>(null), navigate = useNavigate();
  const check = useMutation({
    mutationFn: () => api<PasswordTicket>('POST', '/password/code', { name: who || null, code: digits }),
    onSuccess: ({ secret }) => void navigate(`/new-password#${secret}`, { replace: true }),
    onError: () => backTo(form.current, 'one-time-code'),
  });
  const again = useMutation({ mutationFn: () => api('POST', '/password/forgot', { name: who }), onMutate: pressed, onSuccess: (_, __, at) => { setCode(''); check.reset(); here('If there is such an account, another email is on its way', 'ready', at); } });
  const over = check.error instanceof ApiProblem && check.error.code === 'many', ready = digits.length === 6 && !over;
  return (
    <form ref={form} noValidate onSubmit={(e) => { e.preventDefault(); if (ready && !check.isPending) check.mutate(); }}>
      <h1>{who ? 'Look at your email' : 'Type the code'}</h1>
      <p>{who ? `If ${who} has an account here with an email address, a message is on its way. Use the button in it, or type the code here.` : 'It has six digits. You got it from whoever runs movo, or in an email.'}</p>
      {problem(again.error) && <Note tone="fail" title={problem(again.error)} />}
      <Field label="Code" value={code} onChange={setCode} mode="numeric" auto="one-time-code" hint="000 000" error={problem(check.error, 'code') ?? problem(check.error)} />
      <div className="me-foot">
        <Button main big wide submit busy={check.isPending} disabled={!ready}>Continue</Button>
        {who && email && <Button big wide busy={again.isPending} onClick={() => again.mutate()}>Send another email</Button>}
        <BackToSignIn />
      </div>
      {who && <ul className="no-help"><li>Nothing after a few minutes? Look in the spam folder, or ask whoever runs movo for a link.</li><li>If you sign in with Jellyfin, the password is changed there.</li></ul>}
    </form>
  );
}
