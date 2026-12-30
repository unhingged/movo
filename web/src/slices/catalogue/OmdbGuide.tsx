import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, keep, problem } from '../../api/client';
import type { ScoresView } from '../../api/types';
import { Button, Field, Note, useToast } from '../../kit';
import { Paste, Stages } from '../notify/pieces';
import { recall, store } from './storage';
import './catalogue.css';
import '../notify/notify.css';

/* The email can take an hour, so this browser remembers how far somebody came, also between the setup and Settings. */
const FAR = 'movo.omdb';
export const askedOmdb = () => Number(recall(FAR)) > 0;

/** The way to the free key for Rotten Tomatoes and Metacritic. first: in the setup, where the main button is Continue, below. */
export function OmdbGuide({ first }: { first?: boolean }) {
  const [step, setStep] = useState(() => Math.min(Number(recall(FAR)) || 0, 2)), [key, setKey] = useState(''), toast = useToast();
  const go = (to: number) => { store(FAR, to ? String(to) : null); setStep(to); };
  const save = useMutation({ mutationFn: () => api<ScoresView>('PUT', '/catalogue/scores/key', { key: key.trim() }), onSuccess: async (v) => { store(FAR, null); await keep(['settings', 'scores'], v); toast('Rotten Tomatoes and Metacritic are on'); } });
  const type = (v: string) => { setKey(v); save.reset(); };
  return (
    <section className="group" data-k="g-omdb">
      <h2>{first ? 'Get your key' : 'Rotten Tomatoes and Metacritic'}</h2>
      {!first && <p className="me-text">These two need a free key, one for the whole home. OMDb then hears which title it is when somebody opens a page.</p>}
      <form className="ti-guide" noValidate onSubmit={(e) => { e.preventDefault(); if (step === 2 && key.trim() && !save.isPending) save.mutate(); }}>
        <Stages of={[
          { title: 'Ask OMDb for a free key', done: step > 0, got: 'You asked for one', again: 'Ask again', onAgain: () => go(0), now: {
            text: 'Patreon is chosen at first on their page, and that one costs money. Choose FREE instead, type your email address and press Submit.',
            children: <div className="acts"><Button icon="open" href="https://www.omdbapi.com/apikey.aspx">Open OMDb</Button><Button main={!first} onClick={() => go(1)}>I asked for one</Button></div> } },
          { title: 'Press the link in their email', done: step > 1, got: 'The key is switched on', now: {
            text: `The email has the key and a link. The key only works after you press that link. It can take an hour, mostly with Outlook, Hotmail and Yahoo, so look in the spam folder too.${first ? ' You can go on with the setup until then.' : ''}`,
            children: <div className="acts"><Button main={!first} onClick={() => go(2)}>I pressed it</Button></div> } },
          { title: 'Paste the key here', done: false, now: {
            text: 'It has eight letters and numbers.',
            children: <>
              <Field label="Key from OMDb" hint="1a2b3c4d" value={key} onChange={type} error={problem(save.error, 'key')} end={key ? undefined : <Paste label="Paste the key" onText={type} />} />
              {problem(save.error) && <Note tone="fail" title="The key wasn't saved">{problem(save.error)}</Note>}
              <div className="acts"><Button main={!first} submit busy={save.isPending} disabled={!key.trim()}>{save.isPending ? 'Trying' : 'Use this key'}</Button></div>
            </> } },
        ]} />
      </form>
      {first && <p className="foot">OMDb then hears which title it is when somebody opens a page.</p>}
    </section>
  );
}
