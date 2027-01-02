import { type ReactNode, useState } from 'react';
import type { RequestFix, RequestPage, TakeRelease } from '../../api/types';
import { ago, Button, Frames, gb, list, many, Note, say, Slot, useAsk } from '../../kit';
import { useApps } from '../downloads/api';
import { failed, useChange, useTestApp } from './api';
import { differs as changedIt, fixes } from './Choices';
import { WatchButton } from '../play/Parts';
import { OldPath, replaceOld } from './old';
import { Cancel, comesText, type View } from './view';
import { about, cap, clock, effect, label, left, mins, minutes, named, picture, pieces, refused, room, tonight } from './words';

const Box = ({ live, mine, head, acts, children }: { live?: boolean; mine?: boolean; head: string; acts?: ReactNode; children: ReactNode }) => (
  <aside className={`rb-get ${live ? 'rb-live' : ''} ${mine ? 'rb-mine' : ''}`} aria-label={head}><h2>{head}</h2>{children}{acts && <div className="rb-acts">{acts}</div>}</aside>
);
const Bill = ({ lines }: { lines: ([k: string, a: string, b: string] | null | false | undefined)[] }) => <dl className="rb-bill num">{lines.filter((l) => !!l).map(([k, a, b]) => <div key={k} className={k}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>;

function Disk({ size, free }: { size: number; free: number }) {
  const over = size > free, part = Math.min(1, Math.max(.015, size / Math.max(free, 1)));
  return (
    <div className={`rb-disk ${over ? 'over' : ''}`}>
      <p><span>On the disk</span><b className="num">{over ? `${gb(size - free)} too much` : `${room(free - size)} left`}</b></p>
      <i className="rb-bar" style={{ '--s': part.toFixed(4) } as React.CSSProperties} role="img" aria-label={`It takes ${gb(size)} of the ${gb(free)} that is free`} />
      <small>{over ? `Only ${gb(free)} is free. Choose something smaller, or make room.` : 'The filled part is what this takes.'}</small>
    </div>
  );
}
function Room({ main }: { main?: boolean }) {
  const [open, setOpen] = useState(false);
  return <><Button main={main} onClick={() => setOpen(true)}>Make room</Button>{open && <Slot name="make-room" onClose={() => setOpen(false)} />}</>;
}

const ALLOW: Record<string, string> = { small: 'Allow a small file', tv: 'Allow TV quality', best: 'Allow a very large file' };
const allow = (f: RequestFix, p: RequestPage) => (!f.qualityId ? 'Allow any sound' : `${ALLOW[f.qualityId] ?? `Allow ${p.choices.all.find((q) => q.id === f.qualityId)?.name ?? 'another quality'}`}${f.anyLanguage ? ' and any sound' : ''}`);

// ---------- What that gets ----------

export function Result(v: View) {
  const { p, admin, open, pick, choose, changed, sheet, run, act } = v, r = p.request, asked = r.state === 'asked', change = useChange(r.id), sure = useAsk(), g = p.gets, x = pick ?? (open ? g?.offer : r.release) ?? null, busy = act.isPending;
  const end = asked ? (admin ? <Button onClick={() => sheet('decline')}>Decline</Button> : <Cancel {...v} />) : pick && !open ? <Button label={r.state === 'ready' ? 'Keep the one you have' : 'Keep the one on its way'} onClick={() => choose(null)}>Keep it</Button> : null;
  const people = list(r.by.filter((b) => b.id !== v.me).map((b) => b.name)), approve = () => run('approve', people ? `Approved. ${people} will hear about it.` : 'Approved');

  if (!x) {
    const l = fixes(v), loosen = (f: RequestFix) => { changed(f.qualityId ? 'quality' : 'sound'); change.mutate({ ...(f.qualityId ? { qualityId: f.qualityId === p.choices.default ? '' : f.qualityId } : {}), ...(f.anyLanguage ? { languages: [] } : {}) }); };
    const found = g?.found ?? p.look.found, waits = !p.comes && (p.look.looking || (!g && !p.look.at && !p.look.noIndexer));
    const [head, text] = p.comes ? ['Not out yet', comesText(p)] : p.look.looking ? ['Looking', 'movo asks the indexers what there is. This takes a few seconds.'] : !g ? ['No answer', admin ? (p.look.noIndexer ? `There is no indexer for ${r.kind === 'movie' ? 'movies' : 'series'} yet, so movo can't look for it.` : "None of the indexers answers, so movo can't look yet. It tries again by itself.") : `movo can't say yet what there is. You can still ask.`]
      : !found ? ['Nothing out there', 'No indexer has a release of it now. movo looks again by itself.'] : l.length ? ['Nothing fits', `${many(found, 'release')} found, and none of them fits. This would get one:`] : ['Nothing fits', `${many(found, 'release')} found, and none is any good yet. movo looks again every few hours.`];
    return (
      <Box live mine={!admin} head={admin ? 'What that gets' : "What you'd get"} acts={<>
        {l[0] ? <Button main busy={change.isPending} onClick={() => loosen(l[0]!)}>{allow(l[0], p)}, {effect(l[0].forecast, admin)}</Button>
          : admin && (asked ? <Button main busy={busy} onClick={approve}>{p.comes ? 'Approve' : 'Approve and keep looking'}</Button> : r.holdUntil && r.state !== 'nothing' && !p.comes ? <Button main busy={busy} onClick={() => run('start')}>Start now</Button> : !p.comes && <Button main busy={busy} onClick={() => run('again')}>Look again now</Button>)}
        {end}
      </>}>
        <div className="rb-what" aria-live="polite"><p className={`rb-rel ${p.comes || waits ? '' : 'need'}`} data-k="rel-none">{head}</p><p className="rb-src">{text}</p></div>
        {l.length > 1 && <div className="rb-fix">{l.slice(1).map((f) => <Button key={`${f.qualityId} ${f.anyLanguage}`} onClick={() => loosen(f)}>{allow(f, p)}<small>{effect(f.forecast, admin)}</small></Button>)}</div>}
      </Box>
    );
  }

  const size = pick ? pick.size : g?.size ?? x.size, m = pick ? minutes(pick.size, p.speed) : g?.minutes ?? null, w = p.wish, night = w.start === 'tonight';
  const start = night ? (r.holdUntil ? Date.parse(r.holdUntil) : tonight()) : Date.now(), over = admin && p.free != null && size > p.free, base = (changedIt(p) ? p.asAsked?.size : null) ?? g?.size ?? size, differs = changedIt(p) && !!p.asAsked, d = size - base;
  const eps = g?.episodes ?? 0, held = r.state === 'approved' && !!r.holdUntil, bring = pick && r.kind === 'series' ? pick.facts.seasons.filter((s) => w.seasons.includes(s)) : [], part = pick && w.seasons.length > 1 && bring.length > 0 && bring.length < w.seasons.length;
  const old = p.old, take = async () => {
    const no = x.fits ? '' : `movo wouldn't take this one by itself: ${refused(x) || 'it fits worse than the others'}.`;
    if ((old || no) && !await sure(old ? replaceOld(old, no && `${no} `) : { title: 'Take it anyway?', text: no, ok: 'Take it' })) return;
    run('take', `${asked ? 'Approved' : 'Done'}. movo gets the ${gb(size)} one${night ? ' tonight' : ''}.`, { offerId: x.id, anyway: !x.fits, old } satisfies TakeRelease);
  };
  const text = !open ? (r.state === 'ready' ? 'Replace it with this' : 'Switch to this one') : asked ? (over ? 'Approve, wait for room' : pick ? `Approve this${night ? ' for tonight' : ' release'}` : night ? 'Approve for tonight' : 'Approve and start now') : night ? 'Get this one tonight' : 'Get this one now';
  const main = !admin ? null : open && held && !pick ? <Button main busy={busy} onClick={() => run('start')}>Start now</Button> : <Button main busy={busy} onClick={() => (asked && !pick ? approve() : void take())}>{text}</Button>;
  return (
    <Box live mine={!admin} head={pick && !open ? "What you'd get instead" : admin ? 'What that gets' : "What you'd get"} acts={<>{main}{end}</>}>
      <div className="rb-what" aria-live="polite">
        <p key={`rel-${named(x)}`} className="rb-rel" data-k={`rel-${named(x)}`}>{picture(x.facts)}</p>
        <p key={`src-${named(x)}`} className="rb-src" data-k={`src-${named(x)}`}>{about(x)}{!pick && g && g.downloads > 1 && ` It comes in ${g.downloads} downloads.`}{part && ` It brings ${pieces(bring, [])}. movo looks for the rest itself.`}</p>
        <Bill lines={[admin && ['size', r.kind === 'series' && !pick ? many(eps, 'episode') : 'Size', size > 0 ? gb(size) : 'Not known'], m != null && ['time', 'Download', mins(m)], m != null && admin ? ['by', 'Ready by', cap(clock(start + m * 60_000))] : !admin && ['by', 'Starts', `when ${p.boss} says yes`]]} />
      </div>
      {!pick && !!g?.short && <p className="rb-than">{many(g.short, 'episode')} of these {g.short === 1 ? "isn't" : "aren't"} out there yet. movo keeps looking for {g.short === 1 ? 'it' : 'them'}.</p>}
      {admin && (pick || open) && (p.old ? <p className="rb-than">You had this film before movo. Once the new one is in its place, movo deletes <OldPath of={p.old} />. This can't be undone.</p> : p.stays && <p className="rb-than">You had this film before movo. It stays where it is, beside the new one.</p>)}
      {admin && asked && <p className="rb-than">{pick || differs ? (Math.abs(d) < 1e8 ? `The same size ${differs ? 'as asked for' : "as movo's choice"}` : `${gb(Math.abs(d))} ${d < 0 ? 'less' : 'more'} ${differs ? 'than asked for' : "than movo's choice"}`) : 'Just as it was asked for'}</p>}
      {admin ? p.free != null && <><Disk size={size} free={p.free} />{over && <div className="rb-fix"><Room /></div>}</> : <p className="rb-than">Changes count at once. {p.boss} sees them.</p>}
    </Box>
  );
}

// ---------- On its way, in trouble, declined or ready: the same panel, with where it is and what can still be done ----------

export function Progress(v: View) {
  const { p, admin, run, act } = v, r = p.request, st = say(r), x = r.release, busy = act.isPending, doing = (a: string) => busy && act.variables.act === a, frames = <Frames of={r} big />;
  // A link doesn't always say how large it is
  const size = p.parts.reduce((n, q) => n + q.size, 0) || (r.state === 'ready' && x?.size) || 0;
  const press = (name: string, text: string, main?: boolean) => <Button key={name} main={main} busy={doing(name)} disabled={busy} onClick={() => run(name)}>{text}</Button>;
  if (r.state === 'declined') return <Box head={st.text} acts={admin && <Button main busy={busy} onClick={() => act.mutate({ act: 'approve' })}>Approve after all</Button>}><p className="rb-src">{r.declinedBecause ?? 'No reason was given.'}</p></Box>;
  if (r.state === 'ready') return (
    <Box head="Ready to watch" acts={<><WatchButton of={{ id: r.titleId, name: r.titleName, kind: r.kind }} /><Button to={`/title/${r.titleId}`}>Open its page</Button></>}>
      {frames}
      {x && <><p className="rb-rel">{picture(x.facts)}</p><p className="rb-src">{about(x)}</p><Bill lines={[size > 0 && ['size', 'Size', gb(size)], ['by', 'Added', ago(r.steps.at(-1)?.at ?? r.askedAt).toLowerCase()]]} /></>}
    </Box>
  );

  const what = x && admin && <p className="rb-src">{label(x)}. {about(x).split('. ').slice(1).join('. ')}</p>, parts = p.parts.length > 1 && <Parts p={p} />;
  if (r.stuck) {
    const again = press('again', 'Try again'), ways: Record<string, ReactNode> = {
      client: r.stuck.missing ? <Button main to="/settings/downloads">Connect one</Button> : <TestApp id={r.id} kind={x?.protocol === 'usenet' ? 'usenet' : 'torrent'} />, stalled: <>{press('next', 'Take the next best now', true)}{press('wait', 'Keep waiting')}</>, space: <Slot name="request-space" requestId={r.id} main><Room main />{again}</Slot>,
      sites: <><Button main to="/indexers">See the indexers</Button>{again}</>, nothing: press('again', 'Look again now', true), // One question at a time. The next one follows when this one is answered
      check: <Button main to={`/checks?id=${p.parts.find((x) => x.checkId)?.checkId ?? ''}`}>Answer</Button>,
    };
    return (
      <Box head={st.text} acts={admin && <>{ways[r.stuck.code]}<Cancel {...v} /></>}>
        {frames}
        <p className="rb-src">{admin ? r.stuck.text : r.stuck.code === 'nothing' ? "movo looks again every few hours. You don't have to do anything." : `movo keeps trying, and ${p.boss} can see it. You'll hear when it's ready.`}</p>
        {what}{parts}
      </Box>
    );
  }

  const run1 = r.state === 'downloading', done = p.parts.reduce((n, q) => n + (q.size * q.percent) / 100, 0);
  return (
    <Box head={r.state === 'asked' ? 'Where it is' : r.holdUntil ? st.text : 'On its way'} acts={admin ? <>{r.holdUntil && !p.comes && press('start', 'Start now', true)}<Cancel {...v} /></> : null}>
      {frames}
      {r.holdUntil ? p.comes && <p className="rb-src">{comesText(p)}</p> : <p className="rb-rel num">{run1 ? `${Math.round(r.percent)}%` : st.text}</p>}
      {(run1 || r.state === 'importing') && !r.paused && <p className="rb-src num">{run1 && r.minutesLeft != null ? `${left(r.minutesLeft)}${admin && size > 0 ? `, ${gb(done)} of ${gb(size)}` : ''}` : r.copy?.minutesLeft != null ? left(r.copy.minutesLeft) : '\u00a0'}</p>}
      {what}{parts}
    </Box>
  );
}

/** Asks the download app now. What waited for it goes on when it answers. */
function TestApp({ id, kind }: { id: string; kind: 'torrent' | 'usenet' }) {
  const app = useApps().data?.find((a) => (a.kind === 'sabnzbd') === (kind === 'usenet')), name = app?.name ?? 'The download app', test = useTestApp(id, name);
  return <>{test.data && !test.data.answers && !test.isPending && <Note tone="need" title={`${name} still doesn't answer`} />}{failed(test.error) && <Note tone="fail" title={failed(test.error)} />}<Button main busy={test.isPending} disabled={test.isPending} onClick={() => test.mutate()}>{test.isPending ? 'Testing' : `Test ${app?.name ?? 'it'} again`}</Button></>;
}

/** Several downloads that belong to one request, each with its own state. */
const Parts = ({ p }: { p: RequestPage }) => (
  <Bill lines={p.parts.map((q) => [q.id, cap(pieces(q.seasons, q.episodes)) || 'The rest', q.stuck ? say({ ...p.request, stuck: q.stuck }).text : q.state === 'downloading' ? `${Math.round(q.percent)}%` : q.state === 'ready' ? 'Here' : q.state === 'importing' ? 'Being added' : 'Next'])} />
);
