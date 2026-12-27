import { useState } from 'react';
import type { AppView, DownloadsView, DownloadView } from '../../api/types';
import { ago, Button, Code, Empty, Go, Group, Load, Note, Page, Row, Tag } from '../../kit';
import { useMoving } from '../requests/api';
import { Moving } from '../requests/lines';
import { host, left, release, size, useAct, useDownloads, useRequests, waitsForApp } from './api';
import { FixSheet } from './FixSheet';
import { TestApp } from './needs';
import { Calm, Chips, Small, Way } from './pieces';
import { RemoveSheet } from './RemoveSheet';

export default function Downloads() {
  const q = useDownloads(), newest = useRequests()?.newest;
  return <Page title="Downloads" light={newest ? [newest, 0.42] : null}><Load of={q}>{(d) => <All of={d} />}</Load></Page>;
}

function All({ of: d }: { of: DownloadsView }) {
  const lists = useRequests(), check = d.now.filter((x) => x.state === 'checking'), run = d.now.filter((x) => x.state === 'downloading'), shown = new Set([...check, ...run].map((x) => x.requestId));
  const next = useMoving(lists?.moving.lines ?? []).filter((r) => !shown.has(r.id)), asked = new Set(next.map((r) => r.id));
  // Something nobody asked for has no request that could stand for it
  const own = d.now.filter((x) => (x.state === 'starting' || x.state === 'filing') && lists && !asked.has(x.requestId ?? '')), now = [...run, ...own];
  return (
    <>
      {d.silent.map((a) => <Silent key={a.kind} of={a} waiting={waitsForApp(lists)} />)}
      {check.length > 0 && <Group head="Is this right?" foot="Complete, but movo isn't sure. They wait until somebody looked.">{check.map((x) => <Row key={x.id} img={<Small of={x.title} />} title={x.title.name} sub={x.stuck?.text ?? x.detail} trail={<Tag tone="need" icon="eye">Check</Tag>} to={`/checks?id=${x.checkId ?? x.id}`} />)}</Group>}
      {now.length > 0 && <Group head="Downloading now">{now.map((x) => <One key={x.id} of={x} />)}</Group>}
      {next.length > 0 && <Group head={now.length ? 'Before and after' : 'On its way'} foot="Titles movo is still looking for, about to download, or adding to the library.">{next.map((r) => <Moving key={r.id} of={r} />)}</Group>}
      {!now.length && !next.length && !check.length && (d.filed.length ? <Calm title="Nothing is downloading">Approved requests show up here while they are on their way.</Calm>
        : <Empty icon="download" title="Nothing is downloading" action={<Button to="/requests">Open requests</Button>}>Approved requests show up here while they are on their way.</Empty>)}
      <Filed of={d.filed} />
    </>
  );
}

function Silent({ of: a, waiting }: { of: AppView; waiting: number }) {
  return <Note tone="need" title={`${a.name} doesn't answer`} actions={<TestApp of={a} waiting={waiting} />}>Downloads wait until it's back. Check that it's running on {host(a.address)}.</Note>;
}

/** What movo put in the library lately. Pressing one opens it to put it right. */
export function Filed({ of }: { of: DownloadsView['filed'] }) {
  const [open, setOpen] = useState<string>();
  return (
    <>
      {of.length > 0 && (
        <Group head="Filed lately" foot="Something in the wrong place? Open it and put it right.">
          {of.slice(0, 5).map((x) => <Row key={x.id} className="fi-filed" img={<Small of={x.title} />} title={x.title.name} sub={<><Code>{x.path}</Code><Chips of={x.tags} /></>} trail={<span className="fi-when">{ago(x.at)}</span>} onClick={() => setOpen(x.id)} />)}
        </Group>
      )}
      {open && <FixSheet id={open} onClose={() => setOpen(undefined)} />}
    </>
  );
}

function One({ of: d }: { of: DownloadView }) {
  const act = useAct(d.id), [remove, setRemove] = useState(false), name = d.title.name, percent = Math.round(d.percent), stuck = d.stuck, page = d.requestId && `/requests/${d.requestId}` as const;
  const at = d.state === 'filing' ? stuck?.text ?? d.detail : stuck ? `${percent}%. ${stuck.text}` : d.paused ? `Paused at ${percent}%` : d.speed > 0 ? [`${percent}%, ${size(d.speed)} a second`, left(d.secondsLeft)].filter(Boolean).join('. ') : d.state === 'starting' ? d.detail : `${percent}%, waiting for somebody who shares it`;
  return (
    <div className="row ad-dl" data-k={d.id}>
      <Small of={d.title} />
      <span className="body">
        {page ? <Go className="ad-open" to={page}>{name}</Go> : <b className="ad-open">{name}</b>}
        <small>{[release(d.facts) || d.what, d.size > 0 && size(d.size), d.app && `in ${d.app}`].filter(Boolean).join(', ')}</small>
        <span className={`ad-meter ${stuck ? 'need' : d.paused ? 'off' : 'run'}`} role="progressbar" aria-label={`${name}, ${percent}%`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${d.percent}%` }} /></span>
        <small className="num">{at}</small>
        <Way way={d.way} at={d.at} />
        <Chips of={d.tags} />
      </span>
      <span className="ad-acts">
        {stuck ? (page && stuck.code !== 'client' ? <Button label={`See options for ${name}`} to={page}>See options</Button> : <Button icon="refresh" label={`Try ${name} again`} busy={act.isPending} onClick={() => act.mutate('retry')}>Try again</Button>)
          : d.state === 'downloading' && <Button round icon={d.paused ? 'play' : 'pause'} busy={act.isPending} label={`${d.paused ? 'Resume' : 'Pause'} ${name}`} onClick={() => act.mutate(d.paused ? 'resume' : 'pause')} />}
        <Button round icon="trash" label={`Remove ${name}`} onClick={() => setRemove(true)} />
      </span>
      {remove && <RemoveSheet of={d} onClose={() => setRemove(false)} />}
    </div>
  );
}
