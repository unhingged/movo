import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, problem } from '../../api/client';
import type { NtfyStep, NtfyView, SavePhones } from '../../api/types';
import { Button, Code, Load, Note, Seg, Sheet, useToast } from '../../kit';
import { askAgain, keepNtfy, oneByOne, useNtfy, useWaiting } from './api';
import { Apps, Bubble, Stages, type Stage } from './pieces';

/** Through ntfy.sh, until movo has an app of its own. There is nothing to connect, so it is only a switch and three things to do on the phone. */
export function PhoneSheet({ onClose }: { onClose: () => void }) {
  const ntfy = useNtfy(), n = ntfy.data;
  return n ? <Steps of={n} onClose={onClose} /> : <Sheet title="Phone notifications" cancel="Close" onClose={onClose}><Load of={ntfy}>{() => null}</Load></Sheet>;
}

function Steps({ of: n, onClose }: { of: NtfyView; onClose: () => void }) {
  const toast = useToast(), p = n.phones, [asked, setAsked] = useState(false), [lost, setLost] = useState(false);
  const save = useMutation({ ...oneByOne('notify', 'ntfy', 'phones'), mutationFn: (say: Partial<SavePhones>) => api<NtfyView>('PUT', '/notify/phones', { on: null, did: null, again: null, ...say } satisfies SavePhones), onSuccess: (now) => { keepNtfy(now); void askAgain(['notify', 'mine']); }, onError: (e) => toast(e.message) });
  const test = useMutation({ mutationFn: () => api('POST', '/notify/phones/test'), onMutate: () => setLost(false), onSuccess: () => setAsked(true) });

  const is = (step: NtfyStep) => p.on && p.done.includes(step), did = (step: NtfyStep) => save.mutate({ did: step }), again = (step: NtfyStep) => save.mutate({ again: step });
  const flip = () => { const { mutate } = save; save.mutate({ on: !p.on }, { onSuccess: () => { setAsked(false); setLost(false); if (p.on) toast('Phones hear nothing from movo now', () => mutate({ on: true })); } }); };
  const arrived = () => save.mutate({ did: 'test' }, { onSuccess: () => { onClose(); toast('Phone notifications work'); } });

  const stages: (Stage & { main: NonNullable<Stage['main']> })[] = [
    { title: 'Switch it on', done: p.on, got: 'On for everybody here', again: 'Switch off', onAgain: flip, main: { label: 'Switch on', onClick: flip }, now: { text: 'It costs nothing, and there is no account to make.' } },
    { title: 'Install the ntfy app on your phone', done: is('app'), got: 'Installed', onAgain: () => again('app'), main: { label: "It's installed", onClick: () => did('app') }, now: { text: 'It is free. movo gets an app of its own later.', children: <Apps /> } },
    { title: 'Subscribe to your topic', done: is('topic'), got: <Code>{p.topic}</Code>, onAgain: () => again('topic'), main: { label: "I'm subscribed", onClick: () => did('topic') }, now: { text: 'In the ntfy app, tap the plus and paste the topic. Leave everything else as it is.', copy: [['Your topic', p.topic ?? '']], children: <p className="no-tip">A topic is a channel. The end of its name is random, so nobody can guess it. Everybody else finds theirs under What reaches me.</p> } },
    {
      title: 'Send a test', done: is('test') && !asked, got: 'It arrived', again: 'Send another', onAgain: () => test.mutate(),
      main: asked ? { label: 'Yes, it arrived', onClick: arrived } : { label: test.isPending ? 'Sending' : 'Send a test', onClick: () => test.mutate(), busy: test.isPending },
      now: asked ? {
        children: (
          <>
            <Note tone="ready" title="Sent. Did it arrive?">Look at the lock screen of your phone.</Note>
            {lost && <ul className="no-sub"><li>Look for a Focus or Do Not Disturb on the phone.</li><li>In the phone's settings, open ntfy and check that notifications are allowed.</li><li>Compare the topic in the ntfy app with the step above.</li><li>The server and the phone both need the internet for this.</li></ul>}
            <div className="acts">{lost ? <Button busy={test.isPending} onClick={() => test.mutate()}>Send it again</Button> : <Button onClick={() => setLost(true)}>It didn't arrive</Button>}</div>
          </>
        ),
      } : { text: 'A short message to your own phone.' },
    },
  ];
  const now = stages.find((s) => !s.done), wrong = problem(test.error) ?? p.trouble;
  return (
    <Sheet title="Phone notifications" cancel="Close" onClose={onClose} main={now && { ...now.main, busy: now.main.busy || save.isPending }}>
      {wrong && <Note tone="fail" title="Phones hear nothing">{wrong}</Note>}
      <Stages of={stages} />
      <Says of={n} />
    </Sheet>
  );
}

function Says({ of: n }: { of: NtfyView }) {
  const show = useMutation({ ...oneByOne('notify', 'ntfy', 'titles'), mutationFn: (on: boolean) => api<NtfyView>('PUT', '/notify/titles', { on }), onSuccess: keepNtfy }), on = useWaiting<boolean>('notify', 'ntfy', 'titles').at(-1) ?? n.showTitles;
  return (
    <section className="group">
      <h2>What they say</h2>
      <Seg label="What notifications say" items={[['yes', 'Show titles'], ['no', 'Only that something happened']]} value={on ? 'yes' : 'no'} onChange={(v) => show.mutate(v === 'yes')} />
      <Bubble title={on ? 'Past Lives' : 'Something you asked for is ready'} text={on ? 'Ready to watch' : 'Open movo to see what it is'} />
      <p className="foot">Each one goes from your server to ntfy.sh, a public server run by the makers of ntfy, and from there to the phone. ntfy.sh keeps it for some hours. If that's too much, choose the second one, or run your own ntfy server.</p>
    </section>
  );
}
