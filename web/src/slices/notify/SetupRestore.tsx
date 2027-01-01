import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, problem, queries } from '../../api/client';
import type { BackupsView, BackupView, RestoredView } from '../../api/types';
import { ago, here, Load, many, Note, pressed, StepBody, toast, useCopy } from '../../kit';
import { back, hello } from './api';
import { Steps } from './pieces';
import { Choose, OwnersPassword } from './RestoreSheet';
import './notify.css';

const STEPS = ['Checking the backup', 'Putting back accounts and settings', 'Putting back requests and history', 'Checking your folders'];

const from = (b: BackupView) => { const t = ago(b.madeAt), day = new Date(b.madeAt).toDateString() === new Date().toDateString() ? 'today' : t[0].toLowerCase() + t.slice(1); return `Made ${day}${b.here ? '' : ' on another computer'}`; };

/** The slot "setup-restore": on a new server, put the backup of an old one back instead of setting it up. code is the one from movo's window. */
export default function SetupRestore({ code, onBusy, onDone }: { code?: string; onBusy: (busy: boolean, wide?: boolean) => void; onDone?: () => void }) {
  const { done: copied, copy } = useCopy(), go = useNavigate(), headers = code ? { 'X-Movo-Code': code } : undefined;
  const [id, setId] = useState<string>(), [password, setPassword] = useState(''), [step, setStep] = useState(0), [done, setDone] = useState<RestoredView>(), [up, setUp] = useState(false);
  const list = useQuery({ queryKey: ['notify', 'found'], queryFn: () => api<BackupsView>('GET', '/backup', undefined, headers), gcTime: 0, enabled: !done, refetchInterval: up ? 1000 : false });
  const update = useMutation({ mutationFn: () => api('POST', '/backup/update', undefined, headers), onSuccess: () => list.refetch() });
  const restore = useMutation({
    mutationFn: async () => {
      onBusy(true);
      const now = await hello(), answer = api<RestoredView>('POST', `/backup/${encodeURIComponent(id!)}/restore`, { password: password || null }, headers);
      // The server does it in one go. The list says in which order, and never gets to its end before the server did
      const clock = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 900);
      try {
        const [said] = await Promise.all([answer, new Promise((go) => { setTimeout(go, 900 * STEPS.length); })]);
        if (said.restarts) await back(now.id);
        return said;
      } catch (e) { onBusy(false); throw e; }
      finally { clearInterval(clock); setStep(0); }
    },
    onSuccess: (r) => { setDone(r); onDone?.(); },
  });

  const view = list.data, u = view?.update, version = view?.version;
  useEffect(() => {
    if (up && u && !u.step && !update.isPending) { setUp(false); onBusy(false); if (!u.failed && !u.newer) toast(`movo is now ${version}`); }
  }, [u, version]);

  if (done) return (
    <StepBody title="Everything is back" text={`${many(done.movies, 'movie')} and ${done.series} series, ${many(done.people, 'person', 'people')} and ${many(done.indexers, 'indexer')}. ${done.lost.length ? `movo can't find ${done.lost.join(' and ')} here. You can choose the folders again in Settings.` : 'Your folders were found where they were.'}`}
      main={{ label: 'Sign in', onClick: () => void queries.invalidateQueries({ queryKey: ['me'] }).then(() => go('/signin')) }} />
  );
  if (restore.isPending) return <Waiting title="Restoring" text="Keep this page open. It takes less than a minute." names={STEPS} at={step} />;
  if (up && u?.newer) return <Waiting title={`Updating movo to ${u.newer}`} text="Then it can read the backup." names={[`Downloading ${u.newer}`, 'Checking the signature', `Starting ${u.newer}`]} at={u.step === 'start' || u.step === 'check' ? 2 : 0} />;

  const picked = view?.backups.find((b) => b.id === id), wrong = problem(restore.error) ?? problem(update.error) ?? (u?.failed && u.why ? `${u.failed} didn't start. ${u.why}` : undefined);
  const main = !view?.backups.length ? { label: 'Look again', busy: list.isFetching && !list.isPending, onClick: () => { const at = pressed(); void list.refetch().then((r) => r.data && !r.data.backups.length && here('No backup there yet', 'need', at)); } }
    : picked?.tooNew && !u?.byButton ? { label: copied ? 'Copied' : 'Copy the commands', disabled: !u?.command, onClick: () => void copy(u!.command!) }
    : picked?.tooNew ? { label: `Update to ${picked.version}`, busy: update.isPending, onClick: () => update.mutate(undefined, { onSuccess: () => { setUp(true); onBusy(true, false); } }) }
      : { label: 'Restore', disabled: !picked || !picked.here && !password, onClick: () => restore.mutate() };
  return (
    <StepBody title="Restore a backup" text={view?.backups.length === 0 ? 'Put the backup file in the folder called backups, next to movo\'s own data. Then it shows up here.' : 'Choose the one to go back to.'} main={main}>
      <Load of={list}>{(b) => (b.backups.length === 0 ? <p className="su-now mono">{b.folder}</p> : (
        <Choose of={b.backups} picked={id} onPick={(x) => { setId(x); setPassword(''); restore.reset(); update.reset(); }} title={from} sub={(x) => `${many(x.people, 'person', 'people')}, ${many(x.titles, 'title')}, movo ${x.version}`} name />
      ))}</Load>
      {picked?.tooNew && <Note tone="need" title={`This backup needs movo ${picked.version}`}>This is {version}, and an older movo can't read what a newer one saved. Update first{u?.command && !u.byButton && ' in a terminal, in the folder with your compose file. Then come back to this page'}. The backup isn't touched.{u?.command && !u.byButton && <code className="mono su-cmd">{u.command}</code>}</Note>}
      {picked && !picked.here && !picked.tooNew && <OwnersPassword value={password} onChange={(p) => { setPassword(p); restore.reset(); }} error={problem(restore.error, 'password')} />}
      {wrong && <Note tone="fail" title={wrong} />}
    </StepBody>
  );
}

const Waiting = ({ title, text, names, at }: { title: string; text: string; names: string[]; at: number }) => (
  <><h1>{title}</h1><p className="su-p">{text}</p><Steps names={names} at={at} /></>
);
