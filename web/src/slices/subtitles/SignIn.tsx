import { useState } from 'react';
import { api, problem } from '../../api/client';
import type { SubtitleSettings, SubtitleSignIn, SubtitleStart, SubtitleTrial } from '../../api/types';
import { Button, Field, list, many, Note, Toggle, useToast } from '../../kit';
import { useTest } from '../downloads/pieces';
import { Paste, Stages, type Stage } from '../notify/pieces';
import { useSaveSettings, useSettingsCall } from './api';
import { Chips, Ticked } from './pieces';
import { inOrder, isKey, masked, SERVICE } from './words';

const did = (all: string[]) => (all.length > 1 ? 'Use these' : 'Use this one');

/**
 * One free account for the whole home, and a key for movo as long as it doesn't bring its own (keyFixed: it does, and then nobody hears of one). movo tries it all before anything starts.
 * first: in the setup, where the languages come first and Continue is the main button, below. again: somebody signs in once more.
 */
export function SignIn({ of: s, first, again, onDone }: { of: SubtitleSettings; first?: boolean; again?: boolean; onDone?: () => void }) {
  // In the setup it stays on the page once it works, with everything ticked
  const on = !!first && s.service !== 'off';
  const [langs, setLangs] = useState(on), [account, setAccount] = useState(on || !!again), [user, setUser] = useState(on || again ? s.user ?? '' : ''), [password, setPassword] = useState(''), [typed, setTyped] = useState(on), [key, setKey] = useState(''), [keyed, setKeyed] = useState(s.keyFixed || on || (!!again && !!s.key && !s.keyRefused)), [odd, setOdd] = useState(false), [works, setWorks] = useState(on), [ticket, setTicket] = useState<string>(), [old, setOld] = useState(true), toast = useToast(), save = useSaveSettings();
  const start = useSettingsCall<SubtitleStart>('PUT', '/site', () => { setWorks(true); setKey(''); if (!first) toast(again ? 'movo is signed in again' : 'movo looks for subtitles from now on'); onDone?.(); });
  const test = useTest((who: SubtitleSignIn) => api<SubtitleTrial>('POST', '/subtitles/site/try', who), (t) => t.trial, (t) => { setPassword(''); if (first) start.mutate({ ticket: t.ticket!, old: null }); else { setTicket(t.ticket!); setWorks(true); } });
  const all = inOrder(s.all), name = (code: string) => all.find((l) => l.code === code)?.name ?? code, home = list(s.home.map(name)), can = !!user.trim() && !!password, bad = test.steps.some((x) => x.state === 'bad') || !!test.fail, keyBad = test.fail?.field === 'key';
  const redo = () => { test.clear(); start.reset(); setTicket(undefined); setWorks(false); setTyped(false); setPassword(''); };
  // The name and the password stay, as long as movo hasn't thrown the password away
  const rekey = () => { test.clear(); start.reset(); setTicket(undefined); setWorks(false); setKeyed(false); setKey(''); if (!password) setTyped(false); };
  const use = () => { const fine = isKey(key.trim()); setOdd(!fine); setKeyed(fine); };
  const go = () => void test.run({ user: user.trim(), password, key: s.keyFixed ? null : key.trim() || null }, [`${SERVICE} answers`, ...(s.keyFixed ? [] : ['The key is right']), 'The name and password are right', 'How many you get a day', `It has ${name(s.home[0] ?? 'en')} ones`, 'movo can save next to your films'], { key });
  const steps = test.steps.filter((x) => !bad || x.state !== 'wait').map((x) => ({ text: x.text, say: x.state === 'ok' || x.state === 'bad' ? x.say : undefined, state: x.state === 'wait' ? '' as const : x.state }));

  const stages: Stage[] = [
    ...(first ? [{ title: 'Choose the languages you read', done: langs, got: home, onAgain: () => setLangs(false), now: { text: 'movo gets each of these for everything new. Everybody can add their own later.', children: <><Chips all={s.all} chosen={s.home} onChange={(c) => save.mutate({ home: c })} /><div className="acts"><Button onClick={() => setLangs(true)}>{did(s.home)}</Button></div></> } } satisfies Stage] : []),
    { title: `Make a free account at ${SERVICE}`, done: account, got: 'You have one', now: { text: 'One is enough for the whole home. If somebody here already has one, use that.', children: <div className="acts"><Button icon="open" href="https://www.opensubtitles.com">{`Open ${SERVICE}.com`}</Button><Button main={!first} onClick={() => setAccount(true)}>I have an account</Button></div> } },
    ...(s.keyFixed ? [] : [{ title: 'Make a key for movo', done: keyed, got: key ? masked(key.trim()) : s.key, onAgain: rekey, now: { text: "movo doesn't bring its own key yet, so it needs one from you. It's free. Sign in on their page for keys, which they call API Consumers, make one with the name movo, and paste it here.", children: <>
      <div className="acts"><Button icon="open" href="https://www.opensubtitles.com/en/consumers">Open the page for keys</Button></div>
      <Field label="Key" value={key} onChange={(v) => { setKey(v); setOdd(false); }} error={odd && 'A key is one word without spaces. Copy only the key, not the whole line.'} end={key ? undefined : <Paste label="Paste the key" onText={(v) => { setKey(v); setOdd(false); }} />} />
      <div className="acts"><Button main={!first} submit disabled={!key.trim()}>Use this key</Button></div>
    </> } } satisfies Stage]),
    { title: 'Sign in', done: typed, got: `As ${user.trim()}`, onAgain: redo, now: { text: `With the name and password you use at ${SERVICE}. movo keeps them on this server.`, children: <>
      <Field label="Name" hint="The name, not the email" value={user} onChange={setUser} end={user ? undefined : <Paste label="Paste the name" onText={setUser} />} />
      <Field label="Password" type="password" value={password} onChange={setPassword} end={password ? undefined : <Paste label="Paste the password" onText={setPassword} />} />
      <div className="acts"><Button main={!first} submit disabled={!can}>Sign in</Button></div>
    </> } },
    { title: 'Try it', done: works, got: 'Everything works', now: { text: steps.length ? '' : "movo goes through it once. It doesn't take any subtitles yet.", children: <>
      {steps.length > 0 && <Ticked of={steps} />}
      {test.fail && !test.steps.some((x) => x.state === 'bad') && <Note tone="fail" title={test.fail.title}>{test.fail.text}</Note>}
      {problem(start.error) && <Note tone="fail" title={problem(start.error)} />}
      <div className="acts">{bad || start.error ? <>{keyBad && s.keyFixed ? null : keyBad ? <Button main={!first} onClick={rekey}>Change the key</Button> : <Button main={!first} onClick={redo}>Change name or password</Button>}{(!test.steps.length || start.error || (keyBad && s.keyFixed)) && <Button onClick={go}>Try again</Button>}</> : <Button main={!first} busy={test.busy || start.isPending} onClick={go}>{test.busy || start.isPending ? 'Trying' : 'Try it'}</Button>}</div>
    </> } },
    ...(first ? [] : [{ title: again ? 'Go on' : 'Start', done: false, now: { text: again ? 'movo goes on with what was waiting.' : `movo gets ${home} for everything new. You can change the languages any time.`, children: <>
      {!again && s.oldCount > 0 && <div className="no-line sb-old"><p><b>Also for the {many(s.oldCount, 'title')} without any</b><span>Films from before movo, too</span></p><Toggle on={old} label="Also for the titles you already have" onChange={setOld} /></div>}
      {problem(start.error) && <Note tone="fail" title={problem(start.error)} />}
      <div className="acts"><Button main busy={start.isPending} onClick={() => start.mutate({ ticket: ticket!, old: again ? null : old })}>{again ? 'Go on' : 'Switch on'}</Button></div>
    </> } } satisfies Stage]),
  ];
  return (
    <form className="sb-guide" noValidate onSubmit={(e) => { e.preventDefault(); if (!account) return; if (!keyed) { if (key.trim()) use(); } else if (!typed && can) setTyped(true); }}>
      {/* In the setup only the name of the step stands above, and the steps are two levels below it */}
      {first && <h2 className="sb-sr">What to do</h2>}
      <Stages of={stages} />
    </form>
  );
}
