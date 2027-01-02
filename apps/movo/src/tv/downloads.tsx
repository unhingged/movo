import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { problem, runs, usePerson } from '@/api/client';
import { useAct, useDownloads } from '@/api/downloads';
import type { DownloadsView, DownloadView, RequestLine } from '@/api/types';
import { Poster } from '@/kit';
import { ago, gb, many, say } from '@/look';
import { useLoads } from '@/phone/downloads/model';
import { loadSays } from '@/phone/downloads/says';
import { lineSays } from '@/phone/requests/model';
import { openPage } from './go';
import { Beside } from './hits';
import { openApp, openLoad } from './loads';
import { B } from './stage/B';
import { Far, Says } from './stage/Cover';
import { Five } from './stage/Five';
import { useCard } from './stage/Glow';
import { Bare, Broken } from './stage/Hold';
import { Foot, Group, Row } from './stage/lists';
import { Reel } from './stage/Nothing';
import { C, EDGE, pt } from './stage/pt';
import { QuietGroup, Stack, Whole } from './stage/Quiet';
import { Room } from './stage/Room';
import { Side } from './stage/Step';
import { useInk, W } from './stage/W';
import { UnsureRow } from './unsure';
import { openElse } from './links';
import { openRequest } from './ways';

/** What is on its way at the left, the programs and the space at home at the right. Only for whoever runs movo. */
export function Downloads() {
  const mine = runs(usePerson()), q = useDownloads(mine), [late] = useState(!q.data);
  if (!mine) return <Room><Bare icon="download" title="Only for whoever runs movo" action={<B main first onPress={() => router.navigate('/requests' as never)}>Your requests</B>}>How far your own titles are is on the page of each request.</Bare></Room>;
  return q.data ? <All of={q.data} late={late} /> : q.error ? <Room><Broken error={q.error} again={() => q.refetch()} /></Room> : <Room quiet={<View style={{ flexDirection: 'row', gap: pt(24) }}><View style={{ width: pt(513.6) }}><QuietGroup head lines={2} high={114} img={[58, 87, 8]} wide={513} /><QuietGroup head lines={2} high={114} img={[58, 87, 8]} wide={513} /></View><View style={{ flex: 1 }}><QuietGroup head lines={3} high={50} wide={342} /></View></View>} />;
}

function All({ of: d, late }: { of: DownloadsView; /** Its places were there first */ late: boolean }) {
  const l = useLoads(d), none = !l.now.length && !l.next.length && !l.check.length, trouble = d.silent.length > 0 || l.sites.length > 0 || l.tight, first = trouble ? 'x' : l.now.length ? 'n' : l.next.length ? 'w' : 'h';
  return (
    <Room light={l.lit}><Whole late={late}>
      <UnsureRow downloads />
      <View style={{ flexDirection: 'row', gap: pt(24), alignItems: 'stretch' }}>
        <Side style={{ width: pt(513.6) }}>
          <Stack>{trouble && <Group key="trouble" head="Needs a look">
            {d.silent.map((a, i) => <Row key={a.kind} first={first === 'x' && !i} icon="download" tone="need" title={`${a.name} doesn't answer`} sub={l.waiting ? `${many(l.waiting, 'title')} ${l.waiting === 1 ? 'is' : 'are'} waiting for it` : 'New downloads wait until it does'} onPress={() => openApp(a.kind)} />)}
            {l.sites.map((x) => <Row key={x.id} icon="indexers" tone="need" title={x.trouble!.title} sub="movo searches the others" onPress={() => openElse(x.trouble!.title, x.trouble!.text)} />)}
            {l.tight && <Row icon="disk" tone="need" title={`${gb(l.disk!.free!)} left for movies and series`} sub="Enough for a title or two" onPress={() => router.push('/storage' as never)} />}
          </Group>}
          {l.now.length > 0 && <Group key="now" head="Downloading">{l.now.map((x, i) => <Loading key={x.id} of={x} first={first === 'n' && !i} />)}</Group>}
          {l.next.length > 0 && <Group key="next" head={l.now.length ? 'Before and after' : 'On its way'} foot="Titles movo is still looking for or about to download.">{l.next.map((r, i) => <Next key={r.id} of={r} first={first === 'w' && !i} />)}</Group>}
          {none && <Reel key="none" title="Nothing is downloading" wide={513.6}>Approved requests show up here while they are on their way.</Reel>}</Stack>
        </Side>
        {(l.apps.length > 0 || l.disk) && <Side style={{ flex: 1 }}>
          <Group head="At home" after={25.5}>
            {l.apps.map(({ of: a, says }) => <Row key={a.kind} high={50} icon={a.answers ? 'check' : 'warn'} tone={a.answers ? 'ready' : 'need'} title={a.name} sub={says} onPress={a.answers ? undefined : () => openApp(a.kind)} />)}
            {l.disk && <Row high={50} icon="disk" first={first === 'h'} tone={l.tight ? 'need' : 'off'} title={`${gb(l.disk.free!)} free`} sub={l.disk.total ? `Of ${gb(l.disk.total)}` : l.disk.path} onPress={() => router.push('/storage' as never)} />}
          </Group>
        </Side>}
      </View>
      {d.filed.length > 0 && <Filed of={d.filed.slice(0, 5)} />}
    </Whole></Room>
  );
}

const Small = ({ id, title }: { id: string; title: string }) => <Poster id={id} title={title} size="m" quiet none={!id} round={pt(8)} style={{ width: pt(58), height: pt(87) }} />;
/** One download: what it is, how far, and a button to pause it. */
function Loading({ of: d, first }: { of: DownloadView; first?: boolean }) {
  const act = useAct(d.id), s = loadSays(d), name = d.title.name;
  return <Beside even first={first} label={[name, s.what, s.says, d.stuck && `${Math.round(d.percent)}%`].filter(Boolean).join(', ')} hint={d.requestId ? 'Opens its request' : 'Shows what movo knows about it'} title={name} sub={s.what} img={<Small id={d.title.id} title={name} />} state={<Bar at={(d.copy?.percent ?? d.percent) / 100} tone={d.stuck ? 'need' : d.paused ? 'off' : 'run'}>{act.error && !act.isPending ? <W size={12.5} high={16} weight="500" tone="fail" numberOfLines={2} accessibilityLiveRegion="polite">{problem(act.error)}</W> : <Says of={{ text: s.says, icon: s.icon, tone: s.tone } as never} size={12.5} high={16} icon={13} bold={2.5} gap={5} />}</Bar>} onPress={() => (d.requestId ? openRequest(d.requestId) : openLoad(d.id))}
    trail={s.runs && <View style={{ marginLeft: pt(8), marginRight: pt(4) }}><B round icon={d.paused ? 'play' : 'pause'} label={`${d.paused ? 'Resume' : 'Pause'} ${name}`} busy={act.isPending} onPress={() => act.mutate(d.paused ? 'resume' : 'pause')} /></View>} />;
}
function Bar({ at, tone, children }: { at: number; tone: 'need' | 'off' | 'run'; children: React.ReactNode }) {
  const c = useInk();
  return <><View style={{ marginTop: pt(8), marginBottom: pt(7) }}><Far at={at} high={6} ground={c.fill2} ink={tone === 'off' ? c.label2 : c[tone]} /></View>{children}</>;
}
/** Still being looked for, or being added. */
function Next({ of: r, first }: { of: RequestLine; first?: boolean }) {
  const me = usePerson(), sub = lineSays(r, me.id, true), st = say(r);
  return <Beside first={first} tall={13.5} label={[r.titleName, sub, st.text].join(', ')} hint="Opens its request" title={r.titleName} sub={sub} img={<Small id={r.titleId} title={r.titleName} />} state={<><Says of={st} size={12.5} high={16} icon={13} bold={2.5} gap={5} /><View style={{ marginTop: pt(7.5), paddingBottom: pt(4) }}><Five of={r} /></View></>} onPress={() => openRequest(r.id)} />;
}

/** What came last, two beside each other. Each opens its page. */
function Filed({ of }: { of: DownloadsView['filed'] }) {
  const card = useCard(), rows = Array.from({ length: Math.ceil(of.length / 2) }, (_, i) => of.slice(i * 2, i * 2 + 2));
  return (
    <View style={{ marginBottom: pt(30) }}>
      <W size={15.5} high={19} weight="600" accessibilityRole="header" style={{ marginHorizontal: pt(4), marginBottom: pt(9) }}>Filed lately</W>
      <View style={{ borderRadius: pt(20), backgroundColor: card, boxShadow: EDGE }}>
        {rows.map((two, i) => <View key={two[0]!.id} style={{ flexDirection: 'row' }}>{two.map((x) => <View key={x.id} style={{ width: pt(440) }}>{i > 0 && <View style={{ position: 'absolute', left: pt(66), right: 0, top: 0, height: pt(0.5), backgroundColor: C.sep }} />}<Row high={82} title={x.title.name} sub={[ago(x.at), ...x.tags].join(', ')} img={<Poster id={x.title.id} title={x.title.name} size="s" quiet none={!x.title.id} round={pt(6)} style={{ width: pt(40), height: pt(60) }} />} onPress={x.title.id ? () => openPage(x.title.id) : undefined} /></View>)}</View>)}
      </View>
      <Foot>Something in the wrong place? Put it right on the phone or in a browser.</Foot>
    </View>
  );
}
