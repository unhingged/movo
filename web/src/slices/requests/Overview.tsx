import type { OverviewView } from '../../api/types';
import { Group, gb, Icon, list, Load, many, Page, Row, Slot } from '../../kit';
import type { Need } from '../../slice';
import { useNeeds } from '../../slices';
import { useApps, usePlayer } from '../downloads/api';
import { useIndexers } from '../indexers/api';
import { useService } from '../subtitles/api';
import { useMoving, useOverview, useRoom } from './api';
import { Asking, Calm, Line, Moving, Small } from './lines';

export default function Overview() {
  const all = useOverview();
  return <Page title="Overview" light={all.data?.newest ? [all.data.newest, 0.42] : null}><Load of={all}>{(o) => <Body of={o} />}</Load></Page>;
}

function Body({ of: o }: { of: OverviewView }) {
  const needs = useNeeds(), hard = needs.filter((n) => n.tone === 'fail'), soft = needs.filter((n) => n.tone !== 'fail'), said = new Set(needs.flatMap((n) => n.requestIds ?? []));
  const added = o.moving.lines.filter((r) => r.more), ask = [...o.waiting.lines, ...added], more = o.waiting.count + added.length - 5, way = useMoving(o.moving.lines).filter((r) => !said.has(r.id));
  return (
    <>
      {needs.length + ask.length ? (
        <Group head="Needs you" foot={more > 0 ? `${more} more under Requests.` : undefined}>
          {hard.map((n) => <One key={n.id} of={n} />)}
          {ask.slice(0, 5).map((r) => <Asking key={r.id} of={r} />)}
          {soft.map((n) => <One key={n.id} of={n} />)}
        </Group>
      ) : <Calm title="Nothing needs you">movo tells you when somebody asks for something or when something stops working.</Calm>}
      {way.length > 0 && <Group head="On its way" foot={o.moving.count > o.moving.lines.length ? `${o.moving.count - o.moving.lines.length} more under Requests.` : undefined}>{way.map((r) => <Moving key={r.id} of={r} />)}</Group>}
      <Server />
      <Slot name="need-window" />
    </>
  );
}

const One = ({ of: n }: { of: Need }) => (
  <Line k={n.poster && n.requestIds?.length === 1 ? n.requestIds[0]! : n.id} img={n.poster ? <Small id={n.poster.id} title={n.poster.name} /> : <span className={`glyph ${n.tone ?? ''}`}><Icon name={n.icon ?? 'warn'} /></span>} title={n.title} sub={n.text} to={n.to} acts={n.acts} />
);

const LOW = 100e9;

/** Two lines about the machine itself: how much room there is, and whether everything it stands on answers. */
function Server() {
  const folders = useRoom().data, apps = useApps().data, sites = useIndexers().data?.filter((x) => x.on), player = usePlayer().data, subs = useService();
  if (!folders || !apps || !sites || !player) return null;
  const known = folders.filter((f) => f.free != null), free = Math.min(...known.map((f) => f.free!)), total = Math.max(...known.map((f) => f.total ?? 0));
  const none = !apps.length && !sites.length && !player.connected;
  const silent = [...apps.filter((a) => !a.answers).map((a) => a.name), ...sites.filter((x) => x.trouble && x.trouble.kind !== 'limit').map((x) => x.name), ...(player.connected && !player.answers ? ['Jellyfin'] : []), ...(subs?.silent ? [subs.name] : [])];
  return (
    <Group head="The server">
      {!folders.length ? <Row icon="disk" title="No folders yet" sub="movo needs to know where your movies and series are" to="/settings/folders" />
        : known.length > 0 && <Row icon="disk" tone={free < LOW ? 'need' : undefined} title={`${gb(free)} free`} sub={`of ${gb(total)}, for movies and series`} to="/settings/folders" />}
      <Row icon="health" tone={none ? undefined : silent.length ? 'need' : 'ready'} to="/health" title={none ? 'Nothing connected yet' : silent.length ? `${list(silent)} ${silent.length > 1 ? "don't" : "doesn't"} answer` : 'Everything answers'}
        sub={`${list([many(sites.length, 'indexer'), ...apps.map((a) => a.name), ...(player.connected ? ['Jellyfin'] : []), ...(subs ? [subs.name] : [])])}${silent.length ? ' are set up' : ''}`} />
    </Group>
  );
}
