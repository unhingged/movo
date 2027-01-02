import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { api, problem } from '@/api/client';
import { SERVICE, useSettingsCall } from '@/api/subtitles';
import type { SubtitleSettings, SubtitleSignIn, SubtitleStart, SubtitleTrial } from '@/api/types';
import { Button, Field, Note, Press, Switched } from '@/kit';
import { Icon, many, SIZE } from '@/look';
import { Doing } from '@/phone/indexers/SignIn';
import { Steps } from '@/phone/parts/Steps';
import { useTrial } from './trial';
import { isKey, masked, nameOf, spoken } from './words';

interface Stage { title: string; done: boolean; got?: string | null; onAgain?: () => void; text: string; inside?: ReactNode }
const Paste = ({ label, onText }: { label: string; onText: (text: string) => void }) => <Press label={label} style={{ width: SIZE.hit, height: SIZE.hit }} onPress={() => void Clipboard.getStringAsync().then((t) => onText(t.trim()))}><View style={{ width: SIZE.hit, height: SIZE.hit, alignItems: 'center', justifyContent: 'center' }}><Icon name="paste" tone="label2" /></View></Press>;
const open = (url: string) => void WebBrowser.openBrowserAsync(url);

/**
 * One free account for the whole home, and a key for movo as long as it doesn't bring its own (keyFixed: it does, and then nobody hears of one). movo tries it all before anything starts.
 * The steps and the words are those of web/src/slices/subtitles/SignIn.tsx. Change both. again: somebody signs in once more.
 */
export function SignIn({ of: s, again, onDone }: { of: SubtitleSettings; again?: boolean; onDone?: () => void }) {
  const [account, setAccount] = useState(!!again), [user, setUser] = useState(again ? s.user ?? '' : ''), [password, setPassword] = useState(''), [typed, setTyped] = useState(false), [key, setKey] = useState(''), [keyed, setKeyed] = useState(s.keyFixed || (!!again && !!s.key && !s.keyRefused)), [odd, setOdd] = useState(false), [works, setWorks] = useState(false), [ticket, setTicket] = useState<string>(), [old, setOld] = useState(true);
  const start = useSettingsCall<SubtitleStart>('PUT', '/site', () => onDone?.());
  const test = useTrial((who: SubtitleSignIn) => api<SubtitleTrial>('POST', '/subtitles/site/try', who), (t) => t.trial, (t) => { setPassword(''); setTicket(t.ticket!); setWorks(true); });
  const home = spoken(s), can = !!user.trim() && !!password, bad = test.steps.some((x) => x.state === 'bad') || !!test.fail, keyBad = test.fail?.field === 'key';
  const redo = () => { test.clear(); start.reset(); setTicket(undefined); setWorks(false); setTyped(false); setPassword(''); };
  // The name and the password stay, as long as movo hasn't thrown the password away
  const rekey = () => { test.clear(); start.reset(); setTicket(undefined); setWorks(false); setKeyed(false); setKey(''); if (!password) setTyped(false); };
  const use = () => { const fine = isKey(key.trim()); setOdd(!fine); setKeyed(fine); }, typeKey = (v: string) => { setKey(v); setOdd(false); };
  const go = () => void test.run({ user: user.trim(), password, key: s.keyFixed ? null : key.trim() || null }, [`${SERVICE} answers`, ...(s.keyFixed ? [] : ['The key is right']), 'The name and password are right', 'How many you get a day', `It has ${nameOf(s.all, s.home[0] ?? 'en')} ones`, 'movo can save next to your films']);

  const stages: Stage[] = [
    { title: `Make a free account at ${SERVICE}`, done: account, got: 'You have one', text: 'One is enough for the whole home. If somebody here already has one, use that.', inside: <><Button icon="open" onPress={() => open('https://www.opensubtitles.com')}>{`Open ${SERVICE}.com`}</Button><Button main onPress={() => setAccount(true)}>I have an account</Button></> },
    ...(s.keyFixed ? [] : [{ title: 'Make a key for movo', done: keyed, got: key ? masked(key.trim()) : s.key, onAgain: rekey, text: "movo doesn't bring its own key yet, so it needs one from you. It's free. Sign in on their page for keys, which they call API Consumers, make one with the name movo, and paste it here.", inside: <>
      <Button icon="open" onPress={() => open('https://www.opensubtitles.com/en/consumers')}>Open the page for keys</Button>
      <Field label="Key" value={key} onChange={typeKey} error={odd ? 'A key is one word without spaces. Copy only the key, not the whole line.' : undefined} end={key ? undefined : <Paste label="Paste the key" onText={typeKey} />} onGo={() => { if (key.trim()) use(); }} />
      <Button main disabled={!key.trim()} onPress={use}>Use this key</Button>
    </> } satisfies Stage]),
    { title: 'Sign in', done: typed, got: `As ${user.trim()}`, onAgain: redo, text: `With the name and password you use at ${SERVICE}. movo keeps them on this server.`, inside: <>
      <Field label="Name" hint="The name, not the email" value={user} onChange={setUser} end={user ? undefined : <Paste label="Paste the name" onText={setUser} />} />
      <Field label="Password" secret value={password} onChange={setPassword} go="go" onGo={() => { if (can) setTyped(true); }} />
      <Button main disabled={!can} onPress={() => setTyped(true)}>Sign in</Button>
    </> },
    { title: 'Try it', done: works, got: 'Everything works', text: test.steps.length ? '' : "movo goes through it once. It doesn't take any subtitles yet.", inside: <>
      <Doing plain of={{ steps: test.steps, fail: bad ? { at: 'step', title: test.fail ? [test.fail.title, test.fail.text].filter(Boolean).join('. ') : undefined } : null }} />
      {test.fail && !test.steps.some((x) => x.state === 'bad') && <Note tone="fail" title={test.fail.title}>{test.fail.text || undefined}</Note>}
      {bad ? <>{keyBad && s.keyFixed ? null : keyBad ? <Button main onPress={rekey}>Change the key</Button> : <Button main onPress={redo}>Change name or password</Button>}{(!test.steps.length || (keyBad && s.keyFixed)) && <Button onPress={go}>Try again</Button>}</> : <Button main busy={test.busy} onPress={go}>{test.busy ? 'Trying' : 'Try it'}</Button>}
    </> },
    { title: again ? 'Go on' : 'Start', done: false, text: again ? 'movo goes on with what was waiting.' : `movo gets ${home} for everything new. You can change the languages any time.`, inside: <>
      {!again && s.oldCount > 0 && <View style={{ marginHorizontal: -14 }}><Switched title={`Also for the ${many(s.oldCount, 'title')} without any`} sub="Films from before movo, too" on={old} onChange={setOld} /></View>}
      {problem(start.error) && <Note tone="fail" title={problem(start.error)!} />}
      <Button main busy={start.isPending} onPress={() => start.mutate({ ticket: ticket!, old: again ? null : old })}>{again ? 'Go on' : 'Switch on'}</Button>
    </> },
  ];
  const now = stages.findIndex((x) => !x.done);
  return <Steps steps={stages.map((x, i) => (x.done ? { title: x.title, done: true, text: x.got ?? undefined, inside: x.onAgain && <View style={{ alignItems: 'flex-start' }}><Button label={`Change: ${x.title}`} onPress={x.onAgain}>Change</Button></View> } : i === now ? { title: x.title, text: x.text || undefined, inside: x.inside } : { title: x.title, later: true }))} />;
}
