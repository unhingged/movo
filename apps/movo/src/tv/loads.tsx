import { View } from 'react-native';
import { problem } from '@/api/client';
import { useSession } from '@/api/session';
import { host, parts, release, size, useAct, useApps, useDownloads, useRequests, useTestApp, waitsForApp } from '@/api/downloads';
import type { AppView } from '@/api/types';
import { Poster, toast } from '@/kit';
import { many, MONO, STUCK } from '@/look';
import { useRemove } from '@/phone/downloads/model';
import { useNoSpace } from '@/phone/downloads/room';
import { B } from './stage/B';
import { frame } from './stage/keep';
import { Group, Row } from './stage/lists';
import { Note } from './stage/Note';
import { pt } from './stage/pt';
import { openSheet, Sheet } from './stage/Sheet';
import { W } from './stage/W';
import { Says } from './ways';

/** A download program that doesn't answer: what is wrong, what to do about it, and a button to ask it again. */
export const openApp = (kind: string) => void openSheet(() => <App kind={kind} />);
function App({ kind }: { kind: string }) { const a = useApps().data?.find((x) => x.kind === kind); return a ? <Silent of={a} /> : <Sheet title="Download app" reads>{null}</Sheet>; }
function Silent({ of: a }: { of: AppView }) {
  const { base } = useSession(), waiting = waitsForApp(useRequests()), test = useTestApp(a.kind, a.name, waiting);
  if (a.answers) return <Sheet title={a.name} reads><Note tone="ready" title="It answers again">Everything that was waiting is on its way.</Note></Sheet>;
  return (
    <Sheet title={a.name} close="Close" main={{ label: test.isPending ? 'Checking' : 'Check again', first: true, busy: test.isPending, onPress: () => test.mutate() }}>
      <Note tone="need" title={a.trouble ? parts(a.trouble)[0] : 'No answer'}>{`${a.trouble ? parts(a.trouble)[1] || `movo asked ${host(a.address)}.` : `movo asked ${host(a.address)} and heard nothing.`}${waiting ? ` ${many(waiting, 'title')} ${waiting > 1 ? 'are' : 'is'} waiting for it.` : ''}`}</Note>
      <View style={{ gap: pt(8), marginHorizontal: pt(2), marginBottom: pt(16) }}>
        {[a.refused ? `See if you can still sign in to ${a.name}. It answers, but it refuses the name, password or key that movo has.` : `See if ${a.name} is running on that computer, and start it if it isn't.`, 'Then check again here.'].map((s, i) => <View key={s} accessible style={{ flexDirection: 'row' }}><W size={14.5} high={19} weight="500" num style={{ width: pt(26) }}>{`${i + 1}.`}</W><W size={14.5} high={19} weight="500" style={{ flex: 1 }}>{s}</W></View>)}
      </View>
      {test.error && !test.isPending && <W size={14.5} high={19} weight="600" tone="fail" accessibilityLiveRegion="polite" style={{ marginHorizontal: pt(2), marginBottom: pt(12) }}>{problem(test.error)}</W>}
      <W size={11.5} high={15} weight="500" tone="label2" style={{ marginHorizontal: pt(2) }}>{`A new address or password is set in a browser, at ${host(base ?? '')}.`}</W>
    </Sheet>
  );
}

/** Something nobody asked for has no page of its own, so what movo knows about it is here. */
export const openLoad = (id: string) => void openSheet(() => <Load id={id} />);
function Load({ id }: { id: string }) {
  const d = useDownloads().data?.now.find((x) => x.id === id), act = useAct(id);
  if (!d) return <Sheet title="Download" reads><Note title="This download is gone">It was removed, or it is in the library already.</Note></Sheet>;
  return (
    <Sheet title={d.title.name} close="Close" main={{ label: 'Remove', first: true, onPress: () => { frame.shut(); openRemove(id); } }}>
      {problem(act.error) && <Note tone="fail" title={problem(act.error)!} after={14} />}
      {d.stuck && <Note tone="need" title={STUCK[d.stuck.code] ?? ''} actions={<B icon="refresh" busy={act.isPending} onPress={() => act.mutate('retry')}>Try again</B>}>{d.stuck.text}</Note>}
      <Group foot="Nobody asked for it. Somebody added it in the download app.">
        <Row icon="download" title={[release(d.facts) || d.what, d.size > 0 && size(d.size)].filter(Boolean).join(', ')} sub={d.app ? `In ${d.app}` : undefined} />
        <Row title="Its way" sub={<>{d.way.map((p, i) => <View key={i} style={{ flexDirection: 'row', gap: pt(8), marginTop: pt(4) }}><W size={11.5} high={15} weight="500" num tone={i === d.at ? 'run' : 'label2'}>{String(i + 1)}</W><W size={11.5} high={15} weight="500" tone={i === d.at ? 'label' : 'label2'} style={{ ...MONO, letterSpacing: 0, flex: 1 }}>{p}</W></View>)}</>} />
        <Row title="Its name" sub={<W size={11.5} high={15} weight="500" tone="label2" style={{ ...MONO, letterSpacing: 0 }}>{d.release}</W>} />
      </Group>
    </Sheet>
  );
}

/** check: it waits for an answer, and this is the no. */
export const openRemove = (id: string, check = false) => void openSheet(() => <Remove id={id} check={check} />);
function Remove({ id, check }: { id: string; check: boolean }) {
  const r = useRemove(id, check, (said) => { frame.shut(); toast(said); });
  if (!r.d) return <Sheet title="Remove" reads><Note title="This download is gone">It was removed, or it is in the library already.</Note></Sheet>;
  return (
    <Sheet title={`Remove ${r.d.title.name}`} close="Cancel" main={{ label: 'Remove', busy: r.go.isPending, onPress: () => r.go.mutate() }}>
      {problem(r.go.error) && <Note tone="fail" title={problem(r.go.error)!} after={14} />}
      <Says>{r.says}</Says>
      {r.asked && <Group><Row first title="Look for another release" sub="movo never takes this one again" chosen={r.next === 'other'} onPress={() => r.setNext('other')} /><Row title="Stop looking" sub="The request ends, and whoever asked is told" chosen={r.next === 'stop'} onPress={() => r.setNext('stop')} /></Group>}
    </Sheet>
  );
}

/** The folder it downloads to has no room, or its disk isn't there. */
export const openNoSpace = (id: string) => void openSheet(() => <NoSpace id={id} />);
function NoSpace({ id }: { id: string }) {
  const s = useNoSpace(id, () => frame.shut());
  if (!s) return <Sheet title="No room" reads><Note tone="ready" title="It has room again">The download carries on.</Note></Sheet>;
  return (
    <Sheet title={s.title} close="Close" reads={!s.go} main={s.go && { label: 'Download it there', first: true, busy: s.go.busy, onPress: s.go.press }}>
      {s.ready && <Says>{s.says}</Says>}
      {problem(s.error) && <Note tone="fail" title={problem(s.error)!} after={14} />}
      {s.inside.length > 0 && <Group head={`In ${s.temp} now`} foot="Each one leaves as soon as it's complete.">{s.inside.map((x) => <Row key={x.id} high={82} img={<Poster id={x.title.id} title={x.title.name} size="s" quiet none={!x.title.id} round={pt(6)} style={{ width: pt(40), height: pt(60) }} />} title={x.title.name} sub={x.sub} />)}</Group>}
      <Says>{s.foot}</Says>
    </Sheet>
  );
}
