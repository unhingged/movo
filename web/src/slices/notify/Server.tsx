import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, problem } from '../../api/client';
import type { BackupEvery, BackupView, HelloView, LogView, ServerView } from '../../api/types';
import { ago, Button, copyText, Group, hasSlot, Icon, Load, many, Note, Page, Row, Seg, Slot, Toggle, useAsk, useToast } from '../../kit';
import { askAgain, back, keepServer, LOCAL, oneByOne, useBackups, useHistory, useServer, useWaiting } from './api';
import { Outside } from './Outside';
import { Steps, useCopy } from './pieces';
import { RestoreSheet } from './RestoreSheet';
import './notify.css';

const UP = ['Backing up', 'Downloading the new version', 'Starting it', 'Checking that everything answers'], AT = ['backup', 'download', 'start', 'check'];
const VERSIONS = 'https://github.com/unhingged/movo/tags';
const EVERY: [BackupEvery, string][] = [['night', 'Every night'], ['week', 'Every week'], ['never', 'Never']];

export default function Server() {
  const server = useServer(), toast = useToast(), [away, setAway] = useState(false), [sheet, setSheet] = useState<'restore' | 'outside' | null>(null);
  /** Shows that movo is away, and comes back by itself with the new one. */
  const leave = async (before: string, done: string) => {
    setAway(true);
    await back(before);
    setAway(false);
    toast(done);
  };
  return (
    <Page title="Server">
      {away && <Note tone="run" title="movo is restarting">This takes about ten seconds. The page comes back by itself.</Note>}
      <Load of={server}>{(s) => (
        <>
          {s.update.failed && <Failed of={s} />}
          <Version of={s} />
          <Backups onRestore={() => setSheet('restore')} />
          <Address of={s} onOutside={() => setSheet('outside')} />
          <Restart of={s} away={away} onAway={(id) => leave(id, 'movo is back')} />
          <Happened />
          {sheet === 'outside' && <Outside home={s.home} onClose={() => setSheet(null)} />}
          {sheet === 'restore' && <RestoreSheet onClose={() => setSheet(null)} onAway={(id) => leave(id, 'Restored')} />}
        </>
      )}</Load>
    </Page>
  );
}

function Failed({ of: { version, update } }: { of: ServerView }) {
  return (
    <Note tone="need" title={`${update.failed} didn't start, so movo went back to ${version}`} actions={<CopyLog>Copy the details</CopyLog>}>
      Nothing was lost, and everyone can use movo as before. {update.why} You can try once more, or wait for the next version.
    </Note>
  );
}

function Version({ of: { version, runs, update: u } }: { of: ServerView }) {
  const toast = useToast(), copy = useCopy(), was = useRef<string>(undefined);
  const look = useMutation({ mutationFn: () => api<ServerView>('POST', '/server/look'), onSuccess: (now) => { keepServer(now); if (!now.update.trouble) toast(now.update.newer ? `${now.update.newer} is ready` : 'movo is up to date'); } });
  const start = useMutation({ mutationFn: () => api('POST', '/server/update'), onSuccess: () => askAgain(['settings', 'server']) });
  // Said once, by the page that saw it happen
  useEffect(() => {
    if (u.step) return void (was.current ??= version);
    if (was.current && was.current !== version) { toast(`movo is now ${version}`); void askAgain(['settings'], ['notify']); }
    was.current = undefined;
  }, [u.step, version]);

  const wrong = problem(start.error) ?? problem(look.error);
  if (u.step) return <Card><b>Updating to {u.newer}</b><p className="soft">People can keep browsing. Downloads carry on.</p><Steps names={UP} at={AT.indexOf(u.step)} /></Card>;
  if (u.newer) return (
    <Card foot={`Now running ${version}. ${runs}.`}>
      <b>movo {u.newer} is ready</b>
      {u.news.length > 0 && <ul className="su-new">{u.news.map((n) => <li key={n}>{n}</li>)}</ul>}
      {u.command ? (
        <>
          <p className="soft">Docker updates movo, so this happens in a terminal, in the folder with your compose file. movo backs itself up first, so going back is one changed line.</p>
          <code className="mono su-cmd">{u.command}</code>
          <div className="acts"><Button main icon="copy" onClick={() => void copy(u.command!)}>Copy the commands</Button></div>
        </>
      ) : u.byButton ? (
        <>
          <p className="soft">movo backs itself up first. If {u.newer} doesn't start, it goes back to {version} by itself.</p>
          <div className="acts"><Button main busy={start.isPending} onClick={() => start.mutate()}>Update to {u.newer}</Button></div>
        </>
      ) : <p className="soft">movo was started by hand here, so it can't update itself. Get the new version and start it the same way. Your data stays where it is.</p>}
      {wrong && <Note tone="fail" title={wrong} />}
    </Card>
  );
  // Without movo's key there is nothing to believe, so it doesn't ask. Pressing Check again would never help
  if (!u.canCheck) return (
    <Group head="Version" className="su-g">
      <Row icon="info" title={`movo ${version}`} sub={`This movo can't check for new versions. The list is on GitHub. ${runs}`} trail={<Button icon="open" href={VERSIONS}>See the versions</Button>} />
    </Group>
  );
  const known = !!u.lookedAt && !u.trouble;
  return (
    <Group head="Version" className="su-g">
      <Row icon={known ? 'checkcircle' : 'info'} tone={known ? 'ready' : undefined} title={`movo ${version}`} sub={wrong ?? (known ? `Up to date. ${runs}` : u.trouble ? `${u.trouble} ${runs}` : runs)} trail={<Button busy={look.isPending} onClick={() => look.mutate()}>Check again</Button>} />
    </Group>
  );
}

const Card = ({ foot, children }: { foot?: string; children: ReactNode }) => (
  <section className="group" data-k="g-Version"><h2>Version</h2><div className="rows su-pad">{children}</div>{foot && <p className="foot">{foot}</p>}</section>
);

function Backups({ onRestore }: { onRestore: () => void }) {
  const backups = useBackups(), toast = useToast(), b = backups.data, last = b?.backups.find((x) => x.here);
  const make = useMutation({ mutationFn: () => api<BackupView>('POST', '/backup'), onSuccess: async () => { await askAgain(['notify', 'backup'], ['settings', 'history']); toast('Backed up'); } });
  const often = useMutation({ ...oneByOne('notify', 'backup'), mutationFn: (every: BackupEvery) => api('PUT', '/backup/every', { every }), onSettled: () => askAgain(['notify', 'backup']) });
  const every = useWaiting<BackupEvery>('notify', 'backup').at(-1) ?? b?.every ?? 'night', wrong = problem(make.error) ?? problem(often.error) ?? b?.trouble;
  return (
    <>
      {wrong && <Note tone="fail" title="The last backup didn't work">{wrong}</Note>}
      <Group head="Backup" className="su-g" foot={every === 'never' ? 'Without backups, a broken disk takes every account, request and setting with it. Your movies aren\'t affected.' : 'Accounts, requests and settings. Your movies aren\'t in it, only the list of them.'}>
        <Row icon="backup" title="Last backup" sub={b ? (last ? ago(last.madeAt) : 'None yet') : ' '} trail={<Button busy={make.isPending} onClick={() => make.mutate()}>Back up now</Button>} />
        <label className="row">
          <span className="glyph"><Icon name="calendar" /></span>
          <span className="body"><b>How often</b></span>
          <span className="trail su-sel"><select value={every} onChange={(e) => often.mutate(e.target.value as BackupEvery)}>{EVERY.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select><Icon name="updown" /></span>
        </label>
        {b && b.backups.length === 0 ? <Row icon="undo" title="Restore a backup" sub="There is none yet" /> : <Row icon="undo" title="Restore a backup" sub={b ? `${many(b.backups.length, 'backup')} kept` : ' '} onClick={onRestore} />}
      </Group>
    </>
  );
}

function Address({ of: { home, onlyHere, outside, way }, onOutside }: { of: ServerView; onOutside: () => void }) {
  const toast = useToast(), copy = useCopy();
  const on = useMutation({ ...oneByOne('settings', 'server'), mutationFn: (before: Pick<ServerView, 'way' | 'outside'>) => api<ServerView>('PUT', '/server/outside', { way: before.way, address: before.outside, anyway: true }), onSuccess: (now) => { keepServer(now); void askAgain(['settings', 'history']); } });
  const off = useMutation({
    ...oneByOne('settings', 'server'),
    mutationFn: (_: Pick<ServerView, 'way' | 'outside'>) => api<ServerView>('DELETE', '/server/outside'),
    onSuccess: (now, before) => { keepServer(now); void askAgain(['settings', 'history']); toast('Off. Only people at home can reach movo', () => on.mutate(before)); },
  });
  const wrong = problem(on.error) ?? problem(off.error);
  return (
    <>
      {wrong && <Note tone="fail" title={wrong} />}
      <Group head="Address" className="su-g" foot={onlyHere ? 'Only this computer can open movo now. Start it with --listen any, and phones and other computers at home can reach it too.' : undefined}>
        <Row icon="home" title="At home" sub={<span className="mono">{home}</span>} trail={<Button icon="copy" onClick={() => void copy(home)}>Copy</Button>} />
        <Row icon="globe" title="From outside" sub={outside ? <span className="mono">{outside}</span> : 'Off. movo only answers at home'} trail={<Toggle label="From outside" on={!!outside} disabled={off.isPending} onChange={(yes) => (yes ? onOutside() : off.mutate({ way, outside }))} />} />
      </Group>
      {!onlyHere && LOCAL.test(new URL(home).hostname) && hasSlot('home-address') && <div className="no-home"><Note tone="need" title="Other devices can't open this address">"localhost" means the device itself there. movo needs the address of this computer for links and messages.</Note><Slot name="home-address" /></div>}
    </>
  );
}

function Restart({ of: { canRestart, runs }, away, onAway }: { of: ServerView; away: boolean; onAway: (id: string) => void }) {
  const ask = useAsk(), restart = useMutation({ mutationFn: () => api<HelloView>('POST', '/server/restart'), onSuccess: (h) => onAway(h.id) });
  const press = async () => { if (await ask({ title: 'Restart movo?', text: 'Everyone loses the page for about ten seconds. Downloads carry on.', ok: 'Restart' })) restart.mutate(); };
  return (
    <>
      {problem(restart.error) && <Note tone="fail" title={problem(restart.error)} />}
      <Group head="Restart" className="su-g">
        <Row icon="refresh" title="Restart movo" sub={canRestart ? 'Downloads carry on. movo is away for about ten seconds' : `Nothing would start it again. movo was started by hand here${runs.startsWith('On ') ? ` ${runs.toLowerCase().replace('mac', 'Mac').replace('windows', 'Windows').replace('linux', 'Linux')}` : ''}, so stop it there and start it again`} trail={<Button disabled={away || !canRestart} busy={restart.isPending} onClick={() => void press()}>Restart</Button>} />
      </Group>
    </>
  );
}

function Happened() {
  const history = useHistory(), [show, setShow] = useState<'all' | 'bad'>('all'), rows = (history.data ?? []).filter((h) => show === 'all' || h.problem);
  return (
    <section className="group" data-k="g-What happened">
      <h2>What happened</h2>
      <div className="su-seg"><Seg label="Show" items={[['all', 'Everything'], ['bad', 'Problems']]} value={show} onChange={setShow} /></div>
      <Load of={history}>{() => (rows.length ? (
        <div className="rows">{rows.slice(0, 8).map((h) => <Row key={h.id} k={h.id} icon={h.problem ? 'warn' : 'info'} tone={h.problem ? 'need' : undefined} title={h.title} sub={h.text} trail={<small>{ago(h.at)}</small>} />)}</div>
      ) : <div className="rows su-pad"><p className="soft">{show === 'bad' ? 'No problems in the last 30 days.' : 'Nothing yet.'}</p></div>)}</Load>
      <p className="foot">For a bug report, copy the full log. Keys and passwords are taken out first.</p>
      <div className="acts"><CopyLog>Copy the full log</CopyLog></div>
    </section>
  );
}

function CopyLog({ children }: { children: string }) {
  const toast = useToast();
  const get = useMutation({ mutationFn: () => api<LogView>('GET', '/server/log'), onSuccess: async (l) => toast((await copyText(l.text)) ? 'Copied' : 'This browser didn\'t copy it. Try again.'), onError: (e) => toast(e.message) });
  return <Button icon="copy" busy={get.isPending} onClick={() => get.mutate()}>{children}</Button>;
}
