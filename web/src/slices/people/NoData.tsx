import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, queries } from '../../api/client';
import { Button, copyText, Empty, Note, useTitle, useToast } from '../../kit';
import { Alone, Frame, Welcome } from './Setup';

/** The slot "no-data": movo runs, but can't write to its folder. The server says how to put it right, and once it is, the guide goes on. */
export default function NoData() {
  const [first] = useState(() => queries.getQueryState<unknown, Error>(['me'])?.error), [seen, setSeen] = useState(false), navigate = useNavigate(), toast = useToast();
  const look = useMutation({
    mutationFn: (_: { at: number; restore?: boolean }) => api('GET', '/setup'),
    onSuccess: async (_, to) => { await navigate('/setup', { replace: true, state: to }); await queries.invalidateQueries({ queryKey: ['me'] }); },
    onError: () => setSeen(true),
  });
  const [say = '', command] = (look.error ?? first)?.message.split('\n\n') ?? [], parts = /^(The folder |movo isn't allowed to write to )(.+?)( belongs to .+|\. Open the folder's .+)$/.exec(say);
  useTitle('Set up movo');
  // Only a movo that was set up before can have one of the other troubles
  if (!parts) return <Alone><Empty icon="warn" title="movo can't start yet" action={<Button main icon="refresh" busy={look.isPending} onClick={() => look.mutate({ at: 0 })}>Try again</Button>}>{say}</Empty></Alone>;
  const note = seen && (
    <Note tone="fail" title="movo can't save anything yet" actions={command && <Button icon="copy" onClick={() => void copyText(command).then((ok) => toast(ok ? 'Copied' : "This browser didn't copy it. Select it and copy."))}>Copy the command</Button>}>
      {parts[1]}<b className="mono">{parts[2]}</b>{parts[3]}{command && <><br /><br /><code className="mono su-cmd">{command}</code></>}
    </Note>
  );
  return <Frame at={0} far={0}><Welcome note={note} start={seen ? 'Try again' : 'Get started'} busy={look.isPending} onStart={() => look.mutate({ at: 1 })} onRestore={() => look.mutate({ at: 0, restore: true })} /></Frame>;
}
