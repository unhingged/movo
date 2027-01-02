import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View as Box } from 'react-native';
import { useApps, useDownloads, useRuns, isFull } from '@/api/downloads';
import type { RequestPage } from '@/api/types';
import { ask, Button as Plain, Frames, Glass, type ButtonProps } from '@/kit';
import { ago, CORNER, gb, say, SIZE, T, useColours, useLarge, usePad } from '@/look';
import { comesOn, useGets } from './model';
import { oldPath } from './old';
import { Cancel, Path, type View } from './view';
import { about, cap, label, left, picture, pieces, room } from './words';

/** On a tablet they are as high as every other button. */
function Button({ big, ...props }: ButtonProps) { const pad = usePad(); return <Plain {...props} big={big && !pad} />; }
const Soft = ({ children }: { children: ReactNode }) => <T tone="label2">{children}</T>;
const Rel = ({ children, need, small }: { children: string; need?: boolean; small?: boolean }) => <T kind="name" num tone={need ? 'need' : 'label'} accessibilityRole="header" style={small && { fontSize: 18, lineHeight: 23, letterSpacing: -0.58 }}>{children}</T>;
/** A card of its own: beside the choices on a tablet, and in the page once something is on its way. */
function Panel({ head, acts, children }: { head: string; acts?: ReactNode; children: ReactNode }) {
  const c = useColours(), pad = usePad();
  return <Box style={{ borderRadius: pad ? CORNER.card(20) : SIZE.card, backgroundColor: c.card, padding: 18, gap: 14 }}><T kind={pad ? 'tinyStrong' : 'smallStrong'} tone="label2">{head}</T>{children}{!!acts && <Box style={{ gap: 8, marginTop: 2 }}>{acts}</Box>}</Box>;
}
function Bill({ lines }: { lines: ([k: string, a: string, b: string] | null | false | undefined)[] }) {
  const c = useColours(), pad = usePad();
  return <Box>{lines.filter((l) => !!l).map(([k, a, b]) => <Box key={k} accessible style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, paddingVertical: pad ? 7 : 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.sep }}><T tone="label2">{a}</T><T num style={{ fontWeight: '600' }}>{b}</T></Box>)}</Box>;
}

/** How much of what is free this takes. short: only the bar and what is left. */
function Disk({ size, free, short }: { size: number; free: number; short?: boolean }) {
  const c = useColours(), large = useLarge(), pad = usePad(), over = size > free, part = Math.min(1, Math.max(0.015, size / Math.max(free, 1))), says = over ? `${gb(size - free)} too much` : `${room(free - size)} left`;
  const high = short ? 8 : pad ? 10 : 6, bar = <Box accessible accessibilityRole="image" accessibilityLabel={`It takes ${gb(size)} of the ${gb(free)} that is free`} style={{ height: high, borderRadius: high, backgroundColor: c.fill2, overflow: 'hidden', flexGrow: 1, flexShrink: 1, minWidth: 60 }}><Box style={{ height: high, borderRadius: high, width: `${part * 100}%`, backgroundColor: over ? c.need : c.key }} /></Box>;
  if (short) return <Box style={{ flexDirection: large ? 'column' : 'row', alignItems: large ? 'stretch' : 'center', gap: large ? 6 : 12 }}>{bar}<T num tone={over ? 'need' : 'label'} style={{ fontWeight: '600' }}>{says}</T></Box>;
  return (
    <Box style={{ gap: 7 }}>
      <Box style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12 }}><T tone="label2">On the disk</T><T kind="strong" num tone={over ? 'need' : 'label'}>{says}</T></Box>
      <Box style={{ flexDirection: 'row' }}>{bar}</Box>
      <T kind={pad ? 'tiny' : 'small'} tone="label2">{over ? `Only ${gb(free)} is free. Choose something smaller, or make room.` : 'The filled part is what this takes.'}</T>
    </Box>
  );
}

// ---------- What that gets ----------

/** bar: there is no room beside the choices, so it is a glass bar that stays at the bottom, with only what has to be known before pressing. */
export function Result({ bar, sheet, ...v }: View & { bar?: boolean }) {
  const { p, admin, open, pick, choose } = v, pad = usePad(), router = useRouter(), r = p.request, wide = !bar, { head, none, title, text, bill, small, disk, main: first, others } = useGets(v, ask), old = p.old, over = !!disk && disk.size > disk.free;
  const end = r.state === 'asked' ? (admin ? <Button big tight={bar} wide={wide} onPress={() => sheet('decline')}>Decline</Button> : <Cancel {...v} sheet={sheet} big wide={wide} />) : pick && !open ? <Button big wide={wide} label={r.state === 'ready' ? 'Keep the one you have' : 'Keep the one on its way'} onPress={() => choose(null)}>Keep it</Button> : null;
  const main = first && <Button main big wide busy={first.busy} feel={first.yes ? 'done' : undefined} onPress={first.press}>{first.label}</Button>;
  // In the bar the main one stands on the right and takes the room there is
  const acts = wide ? <>{main}{end}</> : <Box style={{ flexDirection: 'row', gap: 8 }}>{end}{!!main && <Box style={{ flex: 1 }}>{main}</Box>}</Box>;
  const shell = (inside: ReactNode) => (bar ? <Glass style={{ padding: 14, paddingTop: 13, gap: 9 }}>{inside}{(!!main || !!end) && <Box style={{ gap: 8 }}>{acts}</Box>}</Glass> : <Panel head={head} acts={acts}>{inside}</Panel>);

  if (none) return shell(<>
    <Box accessibilityLiveRegion="polite" style={{ gap: 4 }}><Rel small={bar} need={none.need}>{none.title}</Rel>{bar ? <T tone="label2" style={{ fontSize: 16, lineHeight: 22 }}>{none.text}</T> : <Soft>{none.text}</Soft>}</Box>
    {!bar && others.map((x) => <Button key={x.label} wide busy={x.busy} onPress={x.press}>{x.label}</Button>)}
  </>);

  // Where a file is stands in the letters of a path. What can't be undone is said in the bar too
  const path = old ? oldPath(old) : null, before = path ? small.find((s) => s.includes(path)) : undefined, cost = bill.find(([k]) => k === 'time')?.[2], size = bill.find(([k]) => k === 'size')?.[2], under = admin && r.state === 'asked' ? small.at(-1) : null;
  const says = (s: string) => { const [a, b] = path && s === before ? s.split(path) : [s]; return <T key={s} kind={pad && s === under ? 'tiny' : 'small'} tone="label2" style={pad && s === under && { marginTop: -8 }}>{a}{b !== undefined && <><Path>{path!}</Path>{b}</>}</T>; };
  const makeRoom = over && <Button wide onPress={() => router.push({ pathname: '/sheet/connection', params: { what: 'room' } })}>Make room</Button>;

  // Somebody who asks has one button, so it stands beside the name
  if (bar && !admin) return <Glass style={{ padding: 14 }}><Box style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}><Box accessibilityLiveRegion="polite" style={{ flexGrow: 1, flexShrink: 1, minWidth: 140 }}><Rel small>{title!}</Rel>{!!cost && <T num style={{ fontWeight: '600' }}>{cost}</T>}</Box>{end}</Box></Glass>;
  if (bar) return shell(<>
    <Box accessibilityLiveRegion="polite" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 12, rowGap: 2 }}>
      <Box style={{ flexGrow: 1, flexShrink: 1 }}><Rel small>{title!}</Rel></Box>
      {!!disk && disk.size > 0 && <T num style={{ fontWeight: '600' }}>{size}</T>}
      {!!cost && <T num style={{ fontWeight: '600' }}>{cost}</T>}
    </Box>
    {!!before && says(before)}
    {!!disk && <Disk short {...disk} />}
    {makeRoom}
  </>);
  return shell(<>
    <Box accessibilityLiveRegion="polite" style={{ gap: 5 }}><Rel>{title!}</Rel><Soft>{text}</Soft></Box>
    <Bill lines={bill} />
    {small.map(says)}
    {!!disk && <><Disk {...disk} />{makeRoom}</>}
  </>);
}

// ---------- On its way, in trouble, declined or ready: where it is, and what can still be done ----------

export function Progress(v: View) {
  const { p, admin, away, run, act } = v, router = useRouter(), r = p.request, st = say(r), x = r.release, busy = act.isPending, doing = (a: string) => busy && act.variables.act === a, frames = <Frames of={r} big bare />;
  // A link doesn't always say how large it is
  const size = p.parts.reduce((n, q) => n + q.size, 0) || (r.state === 'ready' && x?.size) || 0;
  const press = (name: string, text: string, main?: boolean) => <Button key={name} main={main} big wide busy={doing(name)} disabled={busy} onPress={() => run(name)}>{text}</Button>;
  if (r.state === 'declined') return <Panel head={st.text} acts={admin && !away && <Button main big wide busy={busy} feel="done" onPress={() => run('approve', 'Approved')}>Approve after all</Button>}><Soft>{r.declinedBecause ?? 'No reason was given.'}</Soft></Panel>;
  if (r.state === 'ready') {
    const film = r.kind === 'movie', open = () => router.push({ pathname: '/title/[id]', params: { id: r.titleId } });
    return (
      <Panel head="Ready to watch" acts={<>{film && <Button main big wide icon="play" onPress={() => router.push({ pathname: '/player', params: { titleId: r.titleId } })}>Watch</Button>}<Button main={!film} big wide onPress={open}>{film ? 'Open its page' : 'Choose an episode'}</Button></>}>
        {frames}
        {x && <><Box style={{ gap: 5 }}><Rel>{picture(x.facts)}</Rel><Soft>{about(x)}</Soft></Box><Bill lines={[size > 0 && ['size', 'Size', gb(size)], ['by', 'Added', ago(r.steps.at(-1)?.at ?? r.askedAt).toLowerCase()]]} /></>}
      </Panel>
    );
  }

  const what = x && admin && <Soft>{`${label(x)}. ${about(x).split('. ').slice(1).join('. ')}`}</Soft>, parts = p.parts.length > 1 && <Parts p={p} />;
  if (r.stuck) {
    const again = press('again', 'Try again'), ways: Record<string, ReactNode> = {
      client: r.stuck.missing ? <Button main big wide onPress={() => router.push('/browser')}>Connect one in a browser</Button> : <AppHelp kind={x?.protocol === 'usenet' ? 'usenet' : 'torrent'} />, stalled: <>{press('next', 'Take the next best now', true)}{press('wait', 'Keep waiting')}</>, space: <Space id={r.id}>{again}</Space>,
      sites: <><Button main big wide onPress={() => router.push('/indexers')}>See the indexers</Button>{again}</>, nothing: press('again', 'Look again now', true),
      // One question at a time. The next one follows when this one is answered
      check: <Button main big wide onPress={() => router.push({ pathname: '/checks', params: { id: p.parts.find((q) => q.checkId)?.checkId ?? '' } })}>Answer</Button>,
    };
    return (
      <Panel head={st.text} acts={admin && !away && <>{ways[r.stuck.code]}<Cancel {...v} big wide /></>}>
        {frames}
        <Box style={{ gap: 6 }}><Soft>{admin ? r.stuck.text : r.stuck.code === 'nothing' ? "movo looks again every few hours. You don't have to do anything." : `movo keeps trying, and ${p.boss} can see it. You'll hear when it's ready.`}</Soft>{what}</Box>
        {parts}
      </Panel>
    );
  }

  const loads = r.state === 'downloading', done = p.parts.reduce((n, q) => n + (q.size * q.percent) / 100, 0);
  return (
    <Panel head={r.state === 'asked' ? 'Where it is' : r.holdUntil ? st.text : 'On its way'} acts={admin && !away ? <>{r.holdUntil && !p.comes && press('start', 'Start now', true)}<Cancel {...v} big wide /></> : null}>
      {frames}
      {r.holdUntil ? p.comes && <Soft>{comesOn(p)}</Soft> : (
        <Box style={{ gap: 5 }}>
          <Rel>{loads ? `${Math.round(r.percent)}%` : st.text}</Rel>
          {(loads || r.state === 'importing') && !r.paused && <T num tone="label2">{loads && r.minutesLeft != null ? `${left(r.minutesLeft)}${admin && size > 0 ? `, ${gb(done)} of ${gb(size)}` : ''}` : r.copy?.minutesLeft != null ? left(r.copy.minutesLeft) : '\u00a0'}</T>}
          {what}
        </Box>
      )}
      {r.holdUntil && what}{parts}
    </Panel>
  );
}

/** The folder it downloads to is full, or the library is: two kinds of too little room, with different ways out. */
function Space({ id, children }: { id: string; children: ReactNode }) {
  const router = useRouter(), full = useDownloads(useRuns()).data?.now.find((x) => x.requestId === id && isFull(x));
  if (full) return <Button main big wide onPress={() => router.push({ pathname: '/sheet/connection', params: { what: 'space', id: full.id } })}>See options</Button>;
  return <><Button main big wide onPress={() => router.push({ pathname: '/sheet/connection', params: { what: 'room' } })}>Make room</Button>{children}</>;
}

/** The download app doesn't answer: what to look at, and where to ask it again. */
function AppHelp({ kind }: { kind: 'torrent' | 'usenet' }) {
  const router = useRouter(), app = useApps().data?.find((a) => (a.kind === 'sabnzbd') === (kind === 'usenet'));
  return <Button main big wide onPress={() => router.push({ pathname: '/sheet/connection', params: { what: 'app', id: app?.kind ?? '' } })}>What to do</Button>;
}

/** Several downloads that belong to one request, each with its own state. */
const Parts = ({ p }: { p: RequestPage }) => (
  <Bill lines={p.parts.map((q) => [q.id, cap(pieces(q.seasons, q.episodes)) || 'The rest', q.stuck ? say({ ...p.request, stuck: q.stuck }).text : q.state === 'downloading' ? `${Math.round(q.percent)}%` : q.state === 'ready' ? 'Here' : q.state === 'importing' ? 'Being added' : 'Next'])} />
);
