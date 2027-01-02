import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { problem, usePerson } from '@/api/client';
import { readLog, restart, useBackUp, useBackups, useHistory, useLook, useOften, useServer } from '@/api/server';
import type { BackupEvery, ServerView } from '@/api/types';
import { ask, Button, CopyButton, Empty, Glyph, Group, Load, Note, Page, Pick, Row, Seg, useBeside } from '@/kit';
import { ago, haptic, many, MONO, T, type Tone, type IconName } from '@/look';
import { Acts } from '@/phone/pad/lines';

/* The server on a tablet, after web/src/slices/notify/Server.tsx. A new version, another address and an old backup stay in the browser: there a wrong step doesn't lock anybody out. */

const EVERY: [BackupEvery, string][] = [['night', 'Every night'], ['week', 'Every week'], ['never', 'Never']];

export default function Server() {
  const router = useRouter(), me = usePerson(), server = useServer(), backups = useBackups(), history = useHistory(), [away, setAway] = useState(false);
  if (me.role !== 'owner') return <Page title="Server" large><Empty icon="server" title="Only for the owner" action={<Button onPress={() => router.navigate('/')}>Home</Button>}>Updates, backups and a restart are theirs.</Empty></Page>;
  return (
    <Page title="Server" large onRefresh={() => Promise.all([server.refetch(), backups.refetch(), history.refetch()])}>
      {away && <Note tone="run" title="movo is restarting">This takes about ten seconds. The page comes back by itself.</Note>}
      <Load of={server}>{(s) => (
        <>
          {s.update.failed && <Note tone="need" title={`${s.update.failed} didn't start, so movo went back to ${s.version}`} actions={<CopyLog>Copy the details</CopyLog>}>{`Nothing was lost, and everyone can use movo as before. ${s.update.why ?? ''} You can try once more, or wait for the next version.`}</Note>}
          <Version of={s} />
          <Backups />
          <Group head="Address" foot={s.onlyHere ? 'Only this computer can open movo now. Start it with --listen any, and phones and other computers at home can reach it too.' : undefined}>
            <Acts img={<Glyph icon="home" />} title="At home" sub={<Mono>{s.home}</Mono>} label={`At home, ${s.home}`}><CopyButton label="Copy the address at home" text={s.home} /></Acts>
            <Row icon="globe" title="From outside" sub={s.outside ? <Mono>{s.outside}</Mono> : 'Off. movo only answers at home'} label={`From outside, ${s.outside ?? 'off'}`} onPress={() => router.push('/browser')} />
          </Group>
          <Restart of={s} away={away} onAway={setAway} />
          <Happened />
        </>
      )}</Load>
    </Page>
  );
}

const Mono = ({ children }: { children: string }) => <T kind="tiny" tone="label2" selectable style={{ ...MONO }}>{children}</T>;

function Version({ of: { version, runs, update: u } }: { of: ServerView }) {
  const router = useRouter(), [said, put] = useBeside(), look = useLook((now) => { if (!now.update.trouble && !now.update.newer) put('movo is up to date'); }), wrong = problem(look.error), known = !!u.lookedAt && !u.trouble;
  if (u.step) return <Note tone="run" title={`Updating to ${u.newer}`}>People can keep browsing. Downloads carry on.</Note>;
  if (u.newer) return (
    <Group head="Version" foot={`Now running ${version}. ${runs}.`}>
      <View style={{ padding: 16, gap: 6 }}>
        <T kind="strong">{`movo ${u.newer} is ready`}</T>
        {u.news.map((n) => <T key={n}>{`\u2022  ${n}`}</T>)}
        <T tone="label2">{u.command ? 'Docker updates movo, so this happens in a terminal, in the folder with your compose file. movo backs itself up first, so going back is one changed line.' : u.byButton ? `movo backs itself up first. If ${u.newer} doesn't start, it goes back to ${version} by itself.` : "movo was started by hand here, so it can't update itself. Get the new version and start it the same way. Your data stays where it is."}</T>
        {!!u.command && <T kind="small" selectable style={{ ...MONO, marginVertical: 6 }}>{u.command}</T>}
        <View style={{ marginTop: 6 }}>{u.command ? <CopyButton main text={u.command}>Copy the commands</CopyButton> : u.byButton ? <Button onPress={() => router.push('/browser')}>Update in the browser</Button> : null}</View>
      </View>
    </Group>
  );
  const sub = wrong ?? (said ? `${said}. ${runs}` : !u.canCheck ? `This movo can't check for new versions. The list is on GitHub. ${runs}` : known ? `Up to date. ${runs}` : u.trouble ? `${u.trouble} ${runs}` : runs);
  return <Group head="Version"><Acts img={<Glyph icon={known ? 'checkcircle' : 'info'} tone={known ? 'ready' : undefined} />} title={`movo ${version}`} sub={sub}>{u.canCheck ? <Button busy={look.isPending} onPress={() => look.mutate()}>Check again</Button> : null}</Acts></Group>;
}

function Backups() {
  const router = useRouter(), b = useBackups().data, make = useBackUp(haptic.done), often = useOften(), last = b?.backups.find((x) => x.here), every = (often.isPending ? often.variables : b?.every) ?? 'night', wrong = problem(make.error) ?? problem(often.error) ?? b?.trouble;
  return (
    <>
      {wrong && <Note tone="fail" title="The last backup didn't work">{wrong}</Note>}
      <Group head="Backup" foot={every === 'never' ? "Without backups, a broken disk takes every account, request and setting with it. Your movies aren't affected." : "Accounts, requests and settings. Your movies aren't in it, only the list of them."}>
        <Acts img={<Glyph icon="backup" />} title="Last backup" sub={b ? (last ? ago(last.madeAt) : 'None yet') : ' '}><Button busy={make.isPending} onPress={() => make.mutate()}>Back up now</Button></Acts>
        <Acts img={<Glyph icon="calendar" />} title="How often"><View><Pick label="How often" value={every} onChange={(e) => often.mutate(e)} items={EVERY} /></View></Acts>
        {b?.backups.length ? <Row icon="undo" title="Restore a backup" sub={`${many(b.backups.length, 'backup')} kept`} onPress={() => router.push('/browser')} /> : <Row icon="undo" title="Restore a backup" sub={b ? 'There is none yet' : ' '} />}
      </Group>
    </>
  );
}

function Restart({ of: { canRestart, runs }, away, onAway }: { of: ServerView; away: boolean; onAway: (away: boolean) => void }) {
  const go = useMutation({ mutationFn: restart, onMutate: () => onAway(true), onSettled: () => onAway(false) });
  const press = async () => { if (await ask({ title: 'Restart movo?', text: 'Everyone loses the page for about ten seconds. Downloads carry on.', ok: 'Restart' })) go.mutate(); };
  return (
    <>
      {problem(go.error) && <Note tone="fail" title={problem(go.error)!} />}
      {go.data === false && <Note tone="fail" title="movo doesn't answer yet">Look at the computer it runs on.</Note>}
      <Group head="Restart"><Acts img={<Glyph icon="refresh" />} title="Restart movo" sub={canRestart ? 'Downloads carry on. movo is away for about ten seconds' : `Nothing would start it again. movo was started by hand here${runs.startsWith('On ') ? ` ${runs.toLowerCase().replace('mac', 'Mac').replace('windows', 'Windows').replace('linux', 'Linux')}` : ''}, so stop it there and start it again`}><Button disabled={away || !canRestart} busy={go.isPending} onPress={() => void press()}>Restart</Button></Acts></Group>
    </>
  );
}

function Happened() {
  const history = useHistory(), [show, setShow] = useState<'all' | 'bad'>('all'), rows = (history.data ?? []).filter((h) => show === 'all' || h.problem).slice(0, 8), look = (bad: boolean): [IconName, Tone | undefined] => (bad ? ['warn', 'need'] : ['info', undefined]);
  return (
    <>
      <T kind="strong" accessibilityRole="header" style={{ marginHorizontal: 4, marginBottom: 10 }}>What happened</T>
      <View style={{ marginBottom: 10, alignItems: 'flex-start' }}><Seg fit label="Show" items={[['all', 'Everything'], ['bad', 'Problems']]} value={show} onChange={setShow} /></View>
      <Load of={history}>{() => (
        <Group foot="For a bug report, copy the full log. Keys and passwords are taken out first.">
          {rows.length ? rows.map((h) => { const [icon, tone] = look(h.problem); return <Row key={h.id} icon={icon} tone={tone} title={h.title} sub={h.text} trail={<T kind="tiny" tone="label2" num>{ago(h.at)}</T>} />; }) : <T tone="label2" style={{ padding: 16 }}>{show === 'bad' ? 'No problems in the last 30 days.' : 'Nothing yet.'}</T>}
        </Group>
      )}</Load>
      <View style={{ marginTop: -14, marginBottom: 12 }}><CopyLog>Copy the full log</CopyLog></View>
    </>
  );
}

function CopyLog({ children }: { children: string }): ReactNode {
  return <CopyButton text={readLog}>{children}</CopyButton>;
}
