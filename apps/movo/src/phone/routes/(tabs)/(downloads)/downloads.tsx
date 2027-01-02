import { useRouter } from 'expo-router';
import { queries, runs, usePerson } from '@/api/client';
import { host, useDownloads } from '@/api/downloads';
import type { DownloadsView } from '@/api/types';
import { Button, Empty, Group, Load, Note, Page, Poster, Row, Tag } from '@/kit';
import { ago, gb, many, useRoomy } from '@/look';
import { UnsureRow } from '@/phone/asks/UnsureRow';
import { Loading } from '@/phone/downloads/Loading';
import { useLoads } from '@/phone/downloads/model';
import { PadMoving } from '@/phone/pad/lines';
import { Calm, PadFiled, PadLoading, Small, TestApp } from '@/phone/pad/owner';
import { Light } from '@/phone/parts/Light';
import { Top } from '@/phone/parts/Top';
import { Within } from '@/phone/parts/Within';
import { Moving } from '@/phone/requests/lines';

/** What is on its way, what is in the way, and how the programs at home are. Only for whoever runs movo. */
export default function Downloads() {
  const router = useRouter(), me = usePerson(), all = useDownloads(runs(me));
  if (!runs(me)) return <Page title="Downloads" large><Empty icon="download" title="Only for whoever runs movo" action={<Button onPress={() => router.navigate('/requests')}>Your requests</Button>}>How far your own titles are is on the page of each request.</Empty></Page>;
  return <Page title="Downloads" large tools={<Top />} onRefresh={() => Promise.all(['downloads', 'clients', 'requests', 'checks'].map((k) => queries.invalidateQueries({ queryKey: [k] })))}><Load of={all}>{(d) => <All of={d} />}</Load></Page>;
}

function All({ of: d }: { of: DownloadsView }) {
  const router = useRouter(), pad = useRoomy(), { apps, sites, check, now, next, disk, tight, waiting, lit } = useLoads(d);
  if (pad) return (
    <Within of={lit}>
      <Light within of={lit} />
      {d.silent.map((a) => <Note key={a.kind} tone="need" title={`${a.name} doesn't answer`} actions={<TestApp of={a} />}>{`Downloads wait until it's back. Check that it's running on ${host(a.address)}.`}</Note>)}
      {check.length > 0 && <Group head="movo asks" foot="Complete, but movo isn't sure. They wait until somebody looked.">{check.map((x) => <Row key={x.id} img={<Small of={x.title} />} title={x.title.name} sub={x.stuck?.text ?? x.detail} trail={<Tag tone="need" icon="eye">Answer</Tag>} onPress={() => router.push({ pathname: '/checks', params: { id: x.checkId ?? x.id } })} />)}</Group>}
      {now.length > 0 && <Group moves head="Downloading now" inset={66}>{now.map((x) => <PadLoading key={x.id} of={x} />)}</Group>}
      {next.length > 0 && <Group moves head={now.length ? 'Before and after' : 'On its way'} foot="Titles movo is still looking for or about to download." inset={66}>{next.map((r) => <PadMoving key={r.id} of={r} />)}</Group>}
      {!now.length && !next.length && !check.length && (d.filed.length ? <Calm title="Nothing is downloading">Approved requests show up here while they are on their way.</Calm>
        : <Empty look="film" icon="download" title="Nothing is downloading" action={<Button onPress={() => router.navigate('/requests')}>Open requests</Button>}>Approved requests show up here while they are on their way.</Empty>)}
      {d.filed.length > 0 && <Group moves head="Filed lately" foot="Something in the wrong place? Open it and put it right." inset={66}>{d.filed.slice(0, 5).map((x) => <PadFiled key={x.id} of={x} />)}</Group>}
    </Within>
  );
  return (
    <Within of={lit}>
      <Light within of={lit} />
      <UnsureRow downloads />
      {(d.silent.length > 0 || sites.length > 0 || tight) && <Group head="Needs a look">
        {d.silent.map((a) => <Row key={a.kind} icon="download" tone="need" title={`${a.name} doesn't answer`} sub={waiting ? `${many(waiting, 'title')} ${waiting === 1 ? 'is' : 'are'} waiting for it` : 'New downloads wait until it does'} onPress={() => router.push({ pathname: '/sheet/connection', params: { what: 'app', id: a.kind } })} />)}
        {sites.map((x) => <Row key={x.id} icon="indexers" tone="need" title={x.trouble!.title} sub="movo searches the others" onPress={() => router.push({ pathname: '/indexers/[id]', params: { id: x.id } })} />)}
        {tight && <Row icon="disk" tone="need" title={`${gb(disk!.free!)} left for movies and series`} sub="Enough for a title or two" onPress={() => router.push('/storage')} />}
      </Group>}
      {now.length > 0 && <Group moves full head="Downloading">{now.map((x) => <Loading key={x.id} of={x} />)}</Group>}
      {next.length > 0 && <Group moves full head={now.length ? 'Before and after' : 'On its way'} foot="Titles movo is still looking for or about to download.">{next.map((r) => <Moving key={r.id} of={r} />)}</Group>}
      {!now.length && !next.length && !check.length && (d.filed.length ? <Note tone="ready" title="Nothing is downloading">Approved requests show up here while they are on their way.</Note>
        : <Empty look="film" icon="download" title="Nothing is downloading">Approved requests show up here while they are on their way.</Empty>)}
      {(apps.length > 0 || disk) && (
        <Group moves head="At home">
          {apps.map(({ of: a, says }) => <Row key={a.kind} icon={a.answers ? 'check' : 'warn'} tone={a.answers ? 'ready' : 'need'} title={a.name} sub={says} onPress={a.answers ? undefined : () => router.push({ pathname: '/sheet/connection', params: { what: 'app', id: a.kind } })} />)}
          {disk && <Row icon="disk" tone={tight ? 'need' : 'off'} title={`${gb(disk.free!)} free`} sub={disk.total ? `Of ${gb(disk.total)}` : disk.path} onPress={() => router.push('/storage')} />}
        </Group>
      )}
      {d.filed.length > 0 && <Group moves head="Filed lately" foot="Something in the wrong place? Open it and put it right.">{d.filed.slice(0, 5).map((x) => <Row key={x.id} img={<Poster id={x.title.id} title={x.title.name} size="s" quiet none={!x.title.id} />} title={x.title.name} sub={[ago(x.at), ...x.tags].join(', ')} onPress={() => router.push({ pathname: '/sheet/connection', params: { what: 'filed', id: x.id } })} />)}</Group>}
    </Within>
  );
}
