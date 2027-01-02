import { useRouter } from 'expo-router';
import { queries, runs, usePerson } from '@/api/client';
import { useApps, usePlayer } from '@/api/downloads';
import { useIndexers } from '@/api/indexers';
import { useFolders } from '@/api/library';
import { useSubtitlesView } from '@/api/mine';
import { useNeeds } from '@/api/needs';
import { useMoving } from '@/api/requests';
import { useOverview } from '@/api/server';
import type { OverviewView } from '@/api/types';
import { Button, Empty, Group, Load, Page, Row } from '@/kit';
import { gb, list, many } from '@/look';
import { PadAsking, PadMoving } from '@/phone/pad/lines';
import { Calm, PadNeed } from '@/phone/pad/owner';
import { Light } from '@/phone/parts/Light';

/** What needs whoever runs movo, what is on its way, and how the server is. A place of its own on a tablet, after web/src/slices/requests/Overview.tsx. */
export default function Overview() {
  const router = useRouter(), me = usePerson(), all = useOverview();
  if (!runs(me)) return <Page title="Overview" large><Empty icon="home" title="Only for whoever runs movo" action={<Button onPress={() => router.navigate('/')}>Home</Button>}>What is new for you is on Home.</Empty></Page>;
  return <Page title="Overview" large onRefresh={() => queries.invalidateQueries()}><Load of={all}>{(o) => <Body of={o} />}</Load></Page>;
}

function Body({ of: o }: { of: OverviewView }) {
  const needs = useNeeds(), hard = needs.filter((n) => n.tone === 'fail'), soft = needs.filter((n) => n.tone !== 'fail'), said = new Set(needs.flatMap((n) => (typeof n.go === 'object' && n.go.pathname === '/request/[id]' ? [String((n.go.params as { id?: string } | undefined)?.id)] : [])));
  const added = o.moving.lines.filter((r) => r.more), asks = [...o.waiting.lines, ...added], more = o.waiting.count + added.length - 5, way = useMoving(o.moving.lines).filter((r) => !said.has(r.id)), rest = o.moving.count - o.moving.lines.length;
  return (
    <>
      <Light within of={o.newest} />
      {needs.length + asks.length ? (
        <Group head="Needs you" inset={66} foot={more > 0 ? `${more} more under Requests.` : undefined}>
          {hard.map((n) => <PadNeed key={n.id} of={n} />)}
          {asks.slice(0, 5).map((r) => <PadAsking key={r.id} of={r} />)}
          {soft.map((n) => <PadNeed key={n.id} of={n} />)}
        </Group>
      ) : <Calm title="Nothing needs you">movo tells you when somebody asks for something or when something stops working.</Calm>}
      {way.length > 0 && <Group head="On its way" inset={66} foot={rest > 0 ? `${rest} more under Requests.` : undefined}>{way.map((r) => <PadMoving key={r.id} of={r} />)}</Group>}
      <Server />
    </>
  );
}

const LOW = 100e9;
/** Two lines about the machine itself: how much room there is, and whether everything it stands on answers. */
function Server() {
  const router = useRouter(), folders = useFolders().data, apps = useApps().data, sites = useIndexers().data?.filter((x) => x.on), player = usePlayer().data, subs = useSubtitlesView().data?.service, finds = !!subs && subs !== 'off' && subs !== 'refused';
  if (!folders || !apps || !sites || !player) return null;
  const known = folders.filter((f) => f.free != null), free = Math.min(...known.map((f) => f.free!)), total = Math.max(...known.map((f) => f.total ?? 0)), none = !apps.length && !sites.length && !player.connected;
  const silent = [...apps.filter((a) => !a.answers).map((a) => a.name), ...sites.filter((x) => x.trouble && x.trouble.kind !== 'limit').map((x) => x.name), ...(player.connected && !player.answers ? ['Jellyfin'] : []), ...(finds && subs === 'away' ? ['OpenSubtitles'] : [])];
  return (
    <Group head="The server">
      {!folders.length ? <Row icon="disk" title="No folders yet" sub="movo needs to know where your movies and series are" onPress={() => router.push('/browser')} />
        : known.length > 0 && <Row icon="disk" tone={free < LOW ? 'need' : undefined} title={`${gb(free)} free`} sub={`of ${gb(total)}, for movies and series`} onPress={() => router.push('/storage')} />}
      <Row icon="health" tone={none ? undefined : silent.length ? 'need' : 'ready'} title={none ? 'Nothing connected yet' : silent.length ? `${list(silent)} ${silent.length > 1 ? "don't" : "doesn't"} answer` : 'Everything answers'}
        sub={`${list([many(sites.length, 'indexer'), ...apps.map((a) => a.name), ...(player.connected ? ['Jellyfin'] : []), ...(finds ? ['OpenSubtitles'] : [])])}${silent.length ? ' are set up' : ''}`} onPress={() => router.push('/health')} />
    </Group>
  );
}
