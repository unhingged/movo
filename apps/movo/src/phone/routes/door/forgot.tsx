import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { problem } from '@/api/client';
import { askForNewPassword, door } from '@/api/door';
import { useSession } from '@/api/session';
import type { DoorView } from '@/api/types';
import { Button, Field, Group, Load, Note, Row } from '@/kit';
import { haptic } from '@/look';
import { Aside, Door, useDoor } from '../../door/parts';

/** A new password: movo writes an email with a code, or somebody who runs movo hands one over. The answer is the same whether or not there is such an account. */
export default function Forgot() {
  const { base } = useSession(), way = useQuery({ queryKey: ['session', base], queryFn: door, retry: false });
  return <Load of={way}>{(d) => (d.email ? <Who jellyfin={d.jellyfin} /> : <Ask of={d} />)}</Load>;
}

function Who({ jellyfin }: { jellyfin: boolean }) {
  const { name: brought } = useLocalSearchParams<{ name?: string }>(), { to, noMail } = useDoor(), [name, setName] = useState(brought ?? ''), who = name.trim();
  const send = useMutation({ mutationFn: () => askForNewPassword(who), onSuccess: () => to('code', 'sign', { who }), onError: haptic.wrong }), go = () => { if (who && !send.isPending) send.mutate(); };
  return (
    <Door title="A new password" text="movo sends you an email with a code." foot={<Button main big wide busy={send.isPending} disabled={!who} onPress={go}>{send.isPending ? 'Sending' : 'Send the email'}</Button>}
      links={<Aside onPress={() => noMail()}>{jellyfin ? 'I joined with Jellyfin' : 'I have a code already'}</Aside>}>
      {problem(send.error) && <Note tone="fail" title={problem(send.error)!} />}
      <Field first label="Name or email" value={name} onChange={setName} auto="name" go="send" onGo={go} error={problem(send.error, 'name')} />
    </Door>
  );
}

/** movo can't write here, so somebody has to help. Also for the owner, who has nobody to ask. */
function Ask({ of: d }: { of: DoorView }) {
  const { to, router } = useDoor();
  return (
    <Door rows sign="mail" tone="need" title="Ask whoever runs movo for a code" text="movo can't send email here, so they make you a code in movo and give it to you. A link works too." foot={<Button main big wide onPress={() => to('code')}>I have a code</Button>} more={<Button big wide onPress={() => router.back()}>Back to sign in</Button>}>
      <Group>
        {d.jellyfin && <Row icon="play" title="You joined with Jellyfin?" sub="Then it's the Jellyfin password. It's changed in Jellyfin." />}
        <Row icon="terminal" title="You run movo yourself?" sub={`Run this on the computer that runs movo, and it shows a code: ${d.on === 'docker' ? 'docker exec movo ' : ''}movo new-password owner`} />
      </Group>
    </Door>
  );
}
