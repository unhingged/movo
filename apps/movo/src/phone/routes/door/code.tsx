import { useMutation } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { api, ApiProblem, problem } from '@/api/client';
import { askForNewPassword } from '@/api/door';
import type { PasswordTicket } from '@/api/types';
import { Button, Note, useBeside } from '@/kit';
import { haptic } from '@/look';
import { NOUN } from '@/lost/about';
import { useBesideCovers } from '../../door/Covers';
import { Aside, Door, useDoor } from '../../door/parts';
import { Code } from '../../parts/Code';

/** The six digits, from an email or by hand. Without a name they came by hand. */
export default function TypeCode() {
  const { who = '' } = useLocalSearchParams<{ who?: string }>(), { noMail, instead } = useDoor(), beside = useBesideCovers(), [code, setCode] = useState(''), [said, sayHere] = useBeside(6000), [cant, setCant] = useState<string>();
  const check = useMutation({ mutationFn: (digits: string) => api<PasswordTicket>('POST', '/password/code', { name: who || null, code: digits }, { as: null }), onSuccess: ({ secret }) => { haptic.done(); instead('new', 'sign', { secret }); }, onError: () => { haptic.wrong(); setCode(''); } });
  const again = useMutation({ mutationFn: () => askForNewPassword(who), onSuccess: () => { setCode(''); check.reset(); sayHere('A new email is on its way'); } }), over = check.error instanceof ApiProblem && ['many', 'used', 'late'].includes(check.error.code);
  const put = (digits: string) => { setCode(digits); if (digits && check.isError && !over) check.reset(); if (digits.length === 6 && !check.isPending) check.mutate(digits); };
  return (
    <Door title={who ? 'Look at your email' : 'Type the code'} text={who ? `If there's an account for ${who}, an email is on its way. Press its button, or type the code.` : 'The six digits you got from whoever runs movo.'}
      foot={!who ? <Button main big wide busy={check.isPending} disabled={code.length < 6} onPress={() => check.mutate(code)}>Continue</Button> : over ? <Button main big wide busy={again.isPending} onPress={() => again.mutate()}>Send a new code</Button> : Platform.OS === 'ios' ? <Button main big wide onPress={() => void Linking.openURL('message://').catch(() => setCant(`This ${NOUN} has no Mail app. Open your email, and come back with the code.`))}>Open Mail</Button> : undefined}
      links={!!who && <View style={{ marginTop: beside ? 0 : -3 }}><Aside onPress={() => noMail(who)}>Nothing came</Aside></View>}>
      {problem(again.error) && <Note tone="fail" title={problem(again.error)!} />}
      {cant && <Note tone="need" title={cant} />}
      {!!said && <Note tone="ready" title={said} />}
      <Code first label="Six digit code" value={code} onChange={put} busy={check.isPending} error={problem(check.error, 'code') ?? problem(check.error)} />
    </Door>
  );
}
