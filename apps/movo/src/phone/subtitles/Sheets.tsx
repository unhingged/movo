import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';
import { useState } from 'react';
import { problem } from '@/api/client';
import { SERVICE, turn, useHistory, useSaveSettings, useSettings, useSettingsCall } from '@/api/subtitles';
import type { SubtitleSettings } from '@/api/types';
import { ask, Bar, Button, Face, Group, Load, Note, Poster, Press, Row, Sheet, Switched, toast } from '@/kit';
import { ago, list, SIZE, T, useColours } from '@/look';
import { CopyRow } from '@/phone/parts/Share';
import { Steps } from '@/phone/parts/Steps';
import { LanguageChips } from './Languages';
import { wayBack } from './back';
import { goesOn, inOrder } from './words';

const Loading = ({ title }: { title: string }) => <Sheet title={title} cancel="Close"><Load of={useSettings()}>{() => null}</Load></Sheet>;

export function LanguagesSheet() {
  const s = useSettings().data, save = useSaveSettings();
  if (!s) return <Loading title="Languages at home" />;
  const one = inOrder(s.all).find((l) => l.code === s.home[0])?.name ?? 'English';
  return (
    <Sheet title="Languages at home" cancel="Done">
      {problem(save.error) && <Note tone="fail" title={problem(save.error)!} />}
      <T kind="head" accessibilityRole="header" style={{ marginHorizontal: 4, marginBottom: 10 }}>For every film and series</T>
      <LanguageChips all={s.all} chosen={s.home} onChange={(home) => save.mutate({ home })} />
      <T kind="small" tone="label2" style={{ marginHorizontal: 4, marginTop: 10, marginBottom: 26 }}>movo gets each of these. Two are plenty for most homes, because each one counts towards the day's limit.</T>
      <Group head="Which kind">
        <Switched title="Skip what the film speaks" sub={`No ${one} subtitles for a film with ${one} sound`} on={s.skip} onChange={(skip) => save.mutate({ skip })} />
        <Switched title="Translate foreign words and signs" sub="For scenes where somebody speaks another language. A film without any is fine too" on={s.foreign} onChange={(foreign) => save.mutate({ foreign })} />
        <Switched title="Describe sounds" sub="For people who don't hear well: a door slams, music plays" on={s.sounds} onChange={(sounds) => save.mutate({ sounds })} />
      </Group>
      <Group head="People who read something else">
        {s.readers.length ? s.readers.map((r) => <Row key={r.person.id} img={<Face of={r.person} />} title={r.person.name} sub={`${list(r.languages.map((l) => l.name))}${r.sounds ? ', with sounds described' : ''}, for what they ask for`} />) : <Row icon="people" title="Nobody has chosen their own" sub="Everybody can, under Account" />}
      </Group>
    </Sheet>
  );
}

/** How much of the day is left, and the account behind it. */
export function ServiceSheet() {
  const router = useRouter(), s = useSettings().data, c = useColours(), back = useSettingsCall('POST', '/site/undo');
  const off = useSettingsCall('DELETE', '/site', () => { router.back(); toast(`${SERVICE} is disconnected`, () => back.mutateAsync()); });
  if (!s) return <Loading title={SERVICE} />;
  const n = s.service === 'usedUp' ? 0 : Math.max(0, s.most - s.used), stop = async () => { if (await ask({ title: `Disconnect ${SERVICE}?`, text: 'Subtitles that are here stay. movo stops looking for new ones.', ok: 'Disconnect', danger: true })) off.mutate(); };
  return (
    <Sheet title={SERVICE} cancel="Close">
      {problem(off.error) && <Note tone="fail" title={problem(off.error)!} />}
      {s.most > 0 && (
        <View accessible style={{ borderRadius: SIZE.card, backgroundColor: c.card, padding: 18, gap: 10, marginBottom: 18 }}>
          <T kind="head" num>{n ? `${n} left today` : 'None left today'}</T>
          <Bar at={s.used / s.most} tone={n ? 'run' : 'off'} high={8} />
          <T kind="small" tone="label2" num>{n ? `${s.used} of ${s.most} are used. movo counts along and never asks for more.` : `All ${s.most} are used. ${goesOn(s.goesOnAt)}.`}</T>
        </View>
      )}
      <Group>
        <Row icon="person" title="Signed in as" sub={s.user ?? undefined} />
        <Row icon="key" title="Sign in again" sub={s.keyFixed ? 'With another account, or after a new password' : 'With another account, password or key'} onPress={() => { router.back(); router.setParams({ again: '1' }); }} />
      </Group>
      <Button danger big wide busy={off.isPending} onPress={() => void stop()}>Disconnect</Button>
      <Credit of={s} />
    </Sheet>
  );
}

/** A folder movo can read and not write to. Only somebody at the server can change that, so this says how. */
export function LockedSheet({ path }: { path: string }) {
  const router = useRouter(), s = useSettings().data, f = s?.locked.find((x) => x.path === path);
  const check = useSettingsCall('POST', '/folders/check', (now) => { if (now.locked.some((x) => x.path === path)) return; router.back(); toast('movo can save here now, and the subtitles are in place', undefined, 'captions'); });
  if (!f) return <Sheet title="movo can't save here" cancel="Close"><Note tone="ready" title="movo can save here now">The subtitles are in place.</Note></Sheet>;
  return (
    <Sheet title="movo can't save here" cancel="Close" ok={check.isPending ? 'Checking' : 'Check again'} busy={check.isPending} onOk={() => check.mutate()}>
      <Note tone="need" title="movo can't write there">{`It can read ${f.path}, but it can't put subtitles next to a film. This takes somebody at the server.`}</Note>
      {f.inContainer ? (
        <>
          <Steps steps={[
            { title: 'Open docker-compose.yml', text: "It's the file you started movo with." },
            { title: `Find the line with ${f.path}`, text: 'If it ends in :ro, take those three signs away. They mean "read only".' },
            { title: 'Start movo again', text: 'In a terminal, in the same folder:', inside: <CopyRow label="In a terminal, in the same folder" text="docker compose up -d" /> },
          ]} />
          <T kind="small" tone="label2" style={{ marginHorizontal: 4, marginBottom: 16 }}>{`Is there no :ro? Then the folder belongs to another user on the server. Give ${f.runsAs}, which movo runs as, permission to write to it.`}</T>
        </>
      ) : <T tone="label2" style={{ marginHorizontal: 4, marginBottom: 16 }}>{`The folder belongs to another user on this computer. Give ${f.runsAs}, which movo runs as, permission to write to it.`}</T>}
      {check.isSuccess && <Note tone="need" title="movo still can't write there">Nothing has changed yet. The subtitles wait until it can.</Note>}
      {problem(check.error) && <Note tone="fail" title={problem(check.error)!} />}
    </Sheet>
  );
}

/** What movo did, the newest first, and a way back for each. */
export function HistorySheet() {
  // The line itself says what became of it, and has the way back
  const h = useHistory(true), [wrong, setWrong] = useState<string>(), flip = async (id: string, way: 'undo' | 'again') => { setWrong(undefined); try { await turn(id, way); } catch (e) { setWrong(problem(e)); } };
  return (
    <Sheet title="What happened" cancel="Close">
      {wrong && <Note tone="fail" title={wrong} />}
      <Load of={h}>{(x) => (x.changes.length === 0 ? <Note title="Nothing yet">Everything movo does with subtitles is listed here.</Note> : (
        <Group foot={x.total > x.changes.length ? 'The rest is in a browser.' : undefined}>
          {x.changes.map((i) => { const way = wayBack(i), word = way === 'again' ? 'Do again' : 'Undo', name = `${i.title.name}${i.episode ? `, episode ${i.episode}` : ''}`; return <Row key={i.id} img={<Poster id={i.title.id} title={i.title.name} size="s" quiet />} title={name} sub={`${i.text}. ${i.undone ? 'Taken back' : ago(i.at)}`} trail={way ? <T kind="smallStrong" tone="run">{word}</T> : undefined} chevron={false} label={way ? `${name}. ${i.text}. ${word}` : undefined} onPress={way ? () => void flip(i.id, way) : undefined} />; })}
        </Group>
      ))}</Load>
    </Sheet>
  );
}

/** OpenSubtitles asks every app to say this wherever subtitles are searched or picked. */
export const Credit = ({ of: { credit: c } }: { of: SubtitleSettings }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 5, marginHorizontal: 4, marginTop: 8 }}><T kind="small" tone="label2">{c.text}</T><Press role="link" label={`${c.text} ${c.name}`} onPress={() => void WebBrowser.openBrowserAsync(c.url)}><View style={{ minHeight: SIZE.hit, justifyContent: 'center' }}><T kind="small" style={{ textDecorationLine: 'underline' }}>{c.name}</T></View></Press></View>;
