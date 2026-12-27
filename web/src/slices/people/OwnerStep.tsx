import { useMutation } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { api, problem, queries } from '../../api/client';
import { usePerson } from '../../api/me';
import type { PersonView, SetupView } from '../../api/types';
import { Face, Field, Group, Icon, Note, Row, StepBody } from '../../kit';
import type { SetupStepProps } from '../../slice';
import { backTo } from './Front';
import { CodeField } from './OwnerCode';
import { hasName, Secret, usual } from './password';

export default function OwnerStep({ onDone }: SetupStepProps) {
  const me = usePerson();
  return (
    <StepBody title="Your account" text="You own this server. Only you can change its settings or remove it." main={{ label: 'Continue', onClick: onDone }}>
      <Group><Row img={<Face of={me} />} title={me.name} sub="Owner" /></Group>
    </StepBody>
  );
}

/** The first account. known is the code from movo's window, when somebody typed it a moment ago for a backup. */
export function MakeOwner({ needsCode, known }: { needsCode: boolean; known: string }) {
  const id = useId(), form = useRef<HTMLFormElement>(null), [name, setName] = useState(''), [password, setPassword] = useState(''), [email, setEmail] = useState(''), [code, setCode] = useState(known);
  const make = useMutation({
    mutationFn: () => api<PersonView>('POST', '/setup/owner', { name, password, email: email.trim() || null, serverName: 'Home', code: code.trim() || null }),
    // The guide goes on by itself once somebody is signed in
    onSuccess: (person) => {
      queries.setQueryData<SetupView>(['me', 'setup', person.id], { hasOwner: true, needsCode: false, at: null, far: null, skipped: [], on: null });
      return queries.invalidateQueries({ queryKey: ['me'], exact: true });
    },
    onError: (e) => {
      for (const [field, auto] of [['name', 'username'], ['password', 'new-password'], ['email', 'email'], ['code', 'one-time-code']] as const) if (problem(e, field)) backTo(form.current, auto);
      if ('code' in e && e.code === 'taken') void queries.invalidateQueries({ queryKey: ['me'] });
    },
  });
  const mail = email.trim(), bad = !!mail && !/^[^\s@]+@([a-z0-9-]+\.)+[a-z]{2,}$/i.test(mail), wrong = problem(make.error, 'code');
  const rules: [string, boolean][] = [['10 characters or more', password.length >= 10], ['Not one of the usual ones, such as password123', !!password && !usual(password)], ["Doesn't contain your name", !!password && !hasName(password, name)]];
  const ready = !!name.trim() && !bad && rules.every(([, ok]) => ok) && (!needsCode || !!code.trim());
  return (
    <StepBody title="Create your account" text="This is the owner's account. It stays on this computer, and there is nothing to confirm." main={{ label: 'Create account', submit: id, busy: make.isPending, disabled: !ready }}>
      <form ref={form} id={id} noValidate onSubmit={(e) => { e.preventDefault(); if (ready && !make.isPending) make.mutate(); }}>
        {problem(make.error) && <Note tone="fail" title={problem(make.error)} />}
        {needsCode && (!known || wrong) && <CodeField value={code} onChange={setCode} error={wrong} />}
        <Field label="Your name" value={name} onChange={setName} auto="username" hint="As the household knows you" error={problem(make.error, 'name')} />
        <Secret fresh big label="Password" value={password} onChange={setPassword} error={problem(make.error, 'password')} />
        <ul className="su-rules">{rules.map(([text, ok]) => <li key={text} className={ok ? 'ok' : ''}><Icon name={ok ? 'checkcircle' : 'circle'} label={ok ? 'Done:' : 'Not yet:'} /><span>{text}</span></li>)}</ul>
        <div className="su-mail"><Field label="Your email, if you like" value={email} onChange={setEmail} type="email" mode="email" auto="email" hint="you@example.com" error={bad && /@[^@]+\.[^@]*$|\s|@.*@/.test(email) ? "This isn't an email address yet." : problem(make.error, 'email')} help="So you can choose a new password if you forget this one. It works once email is set up, later in this guide." /></div>
      </form>
    </StepBody>
  );
}
