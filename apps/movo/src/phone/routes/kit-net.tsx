import * as Clipboard from 'expo-clipboard';
import * as Network from 'expo-network';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { near, read } from '@/api/address';
import { papers } from '@/api/client';
import { causeOf, TIMES } from '@/api/lost';
import { useWay } from '@/api/reach';
import { secondLook } from '@/api/second-look';
import { useSession } from '@/api/session';
import { answers, signOf } from '@/api/signs';
import { tell } from '@/lost/flow';
import { Button, failed, Field, Group, Note, Page, Row, toast } from '@/kit';

/* Only while building: movo://kit-net. A real iPhone and a simulator say different things about a computer that is off, and only the real ones can show what. It sends no sign-in. */

interface Told { what: string; at: string; ms: number; said: string; sign: string; second?: string; cause: string }
const ms = (n: number) => `${(n / 1000).toFixed(2)} s`;

async function ask(what: string, base: string, net: Parameters<typeof causeOf>[1]): Promise<Told> {
  const began = Date.now(), stop = new AbortController(), late = setTimeout(() => stop.abort(), TIMES.EACH);
  let said = '', sign: ReturnType<typeof signOf> | ReturnType<typeof answers>, second: string | undefined;
  try {
    const a = await fetch(`${base}/api/me`, { credentials: 'omit', signal: stop.signal, headers: papers(null) }), text = await a.text();
    let data: unknown; try { data = JSON.parse(text); } catch { data = null; }
    said = `${a.status}, ${text.length} letters`; sign = answers(a.status, data);
  } catch (e) { said = e instanceof Error ? e.message : String(e); sign = stop.signal.aborted ? 'silence' : signOf(said); }
  clearTimeout(late);
  const took = Date.now() - began;
  if (sign === 'unsure') { const from = Date.now(); let word = 'nothing in time'; const s = await secondLook(base, 1500, (w) => { word = w; }); second = `${word} (${s}, ${ms(Date.now() - from)})`; sign = s; }
  return { what, at: base, ms: took, said, sign: sign ?? 'movo, and ready', second, cause: sign ? causeOf(sign, net, near(base), Platform.OS === 'ios') : 'none' };
}

export default function KitNet() {
  const { base } = useSession(), way = useWay(), state = Network.useNetworkState(), [typed, setTyped] = useState(''), [told, setTold] = useState<Told[]>([]), [busy, setBusy] = useState(false);
  useEffect(() => { if (!__DEV__) return; tell({ aside: true }); return () => tell({ aside: false }); }, []);
  if (!__DEV__) return null;
  const run = async (all: [string, string][]) => { setBusy(true); setTold([]); for (const [what, at] of all) { const t = await ask(what, at, way.net); setTold((x) => [...x, t]); } setBusy(false); };
  const host = base ? new URL(base).hostname : '192.168.1.20', net3 = /^\d+\.\d+\.\d+\./.exec(host)?.[0] ?? '192.168.1.';
  const all: [string, string][] = [...(base ? [['This movo', base] as [string, string]] : []), ['Nothing listens there', `http://${host}:6699`], ['Nobody has this number', `http://${net3}253:6686`], ['Another network', 'http://10.99.99.99:6686'], ['No such name', 'https://nobody-is-here.invalid'], ['No such name at home', 'http://nobody-is-here.local:6686']];
  const lines = told.map((t) => `${t.what} (${t.at})\n  ${ms(t.ms)}: ${t.said}\n  ${t.second ? `second look: ${t.second}\n  ` : ''}sign: ${t.sign}, cause: ${t.cause}`);
  const net = `${state.type ?? 'nothing yet'}, connected: ${String(state.isConnected)}, internet: ${String(state.isInternetReachable)}. movo takes it as "${way.net}"`;
  return (
    <Page title="What this device says">
      <Note title="Only for building">It asks a few addresses, the last ones made up, and shows what the device says about each. It sends no sign-in and no name.</Note>
      <Group head="The network"><Row icon="wifi" title={net} sub={`${way.reach === 'here' ? 'movo answers' : 'movo is gone'}${way.lost ? `, looks for it since ${ms(Date.now() - way.lost.from)}, ${way.lost.tries} tries, last: ${way.lost.sign ?? 'none yet'}` : ''}`} /></Group>
      <Field label="Another address" value={typed} onChange={setTyped} auto="address" hint="192.168.1.20:6686" help="For example the computer that is off, or one behind the VPN." />
      <View style={{ gap: 10, marginBottom: 20 }}>
        <Button main big wide busy={busy} onPress={() => void run(all)}>{busy ? 'Asking' : 'Ask all of them'}</Button>
        <Button big wide disabled={busy || !typed.trim()} onPress={() => { try { void run([['Typed', read(typed).base]]); } catch (e) { failed(e instanceof Error ? e.message : 'Not an address'); } }}>Ask the one above</Button>
        {!!told.length && !busy && <Button big wide icon="link" onPress={() => { void Clipboard.setStringAsync([`${Platform.OS} ${String(Platform.Version)}, ${net}`, ...lines.map((l) => (base ? l.replaceAll(host, 'HOME') : l))].join('\n\n')); toast('Copied, without the address of this movo'); }}>Copy all of it</Button>}
      </View>
      {told.map((t) => <Group key={t.what} head={t.what}><Row title={t.at} sub={`${ms(t.ms)}. ${t.said}`} />{t.second ? <Row title="Second look" sub={t.second} /> : null}<Row title={`Sign: ${t.sign}`} sub={`movo would say: ${t.cause}`} /></Group>)}
    </Page>
  );
}
