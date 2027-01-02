import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { problem, runs, usePerson } from '@/api/client';
import { EVERYTHING } from '@/api/library';
import { SERVICE, useSaveSettings, useSettings, useSettingsCall } from '@/api/subtitles';
import type { SubtitleSettings } from '@/api/types';
import { Bar, Button, Empty, Group, Load, Note, Page, Row, Switched, useBeside } from '@/kit';
import { ago, list, many, SIZE, T, useColours } from '@/look';
import { Still } from '@/phone/find/subs/pieces';
import { show } from '@/phone/parts/shown';
import { Credit } from '@/phone/subtitles/Sheets';
import { SignIn } from '@/phone/subtitles/SignIn';
import { goesOn, lower, since, spoken, usedUp, waiting } from '@/phone/subtitles/words';

const sheet = (what: string, id?: string) => ({ pathname: '/sheet/connection' as const, params: id ? { what, id } : { what } });

/** Where subtitles come from and in which languages: the way in as a numbered list, and afterwards what can be set. */
export default function Subtitles() {
  const on = runs(usePerson()), settings = useSettings(), router = useRouter();
  if (!on) return <Page title="Subtitles"><Empty icon="captions" title="Only for whoever runs movo" action={<Button onPress={() => router.push('/account')}>What you read</Button>}>Which languages you read yourself is set under Account.</Empty></Page>;
  return <Page title="Subtitles" onRefresh={() => settings.refetch()}><Load of={settings}>{(s) => <Body of={s} />}</Load></Page>;
}

function Body({ of: s }: { of: SubtitleSettings }) {
  const router = useRouter(), params = useLocalSearchParams<{ again?: string }>(), again = s.service !== 'off' && params.again === '1' && !(s.keyRefused && s.keyFixed), sign = (on: boolean) => router.setParams({ again: on ? '1' : '' });
  if (s.service !== 'off' && !again) return <Set of={s} onAgain={() => sign(true)} />;
  return (
    <>
      {!again && (
        <View style={{ gap: 8, marginHorizontal: 4, marginBottom: 34 }}>
          <View style={{ marginHorizontal: -4, marginBottom: 10, maxWidth: 480 }}><Still id="m-354912" kind="movie" line={{ at: 0, text: 'Ő is eljött? Még a hegedűjét is elhozta.' }} /></View>
          <T kind="name" accessibilityRole="header">Subtitles, by themselves</T>
          <T>{`When a film arrives, movo finds ${spoken(s)} subtitles made for exactly that copy, and puts them next to it.`}</T>
          <T tone="label2">Without this, there is only what comes with a film. That works as before.</T>
        </View>
      )}
      <SignIn key={String(again)} of={s} again={again} onDone={() => sign(false)} />
      {again ? <Button big wide onPress={() => sign(false)}>Not now</Button> : <Credit of={s} />}
    </>
  );
}

/** What can be set. What is missing is on the page of each title. */
function Set({ of: s, onAgain }: { of: SubtitleSettings; onAgain: () => void }) {
  const router = useRouter(), c = useColours(), save = useSaveSettings(), some = s.readers.map((r) => r.person.name), later = s.oldCount > 0 && (!s.old || s.sweep), l = s.last;
  return (
    <>
      <Trouble of={s} onAgain={onAgain} />
      {problem(save.error) && <Note tone="fail" title={problem(save.error)!} />}
      {s.sweep && <View accessible style={{ borderRadius: SIZE.card, backgroundColor: c.card, padding: 16, gap: 10, marginBottom: 18 }}><View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}><T kind="strong">Looking through what you have</T><T num tone="label2">{`${s.sweep.done} of ${s.sweep.of}`}</T></View><Bar at={s.sweep.done / Math.max(1, s.sweep.of)} tone="run" /></View>}
      <Group>
        <Row icon="globe" title="Languages" sub={`${spoken(s)} for everything${some.length ? `. ${list(some)} ${some.length > 1 ? 'read' : 'reads'} something else` : ''}`} onPress={() => router.push(sheet('languages'))} />
        <Row icon="link" tone={s.service === 'refused' ? 'need' : undefined} title={SERVICE} sub={s.service === 'away' ? "Doesn't answer" : s.service === 'refused' ? (s.keyRefused ? "Doesn't accept the key" : "Doesn't let movo in") : `${s.used} of ${s.most} used today`} onPress={() => router.push(sheet('service'))} />
      </Group>
      <Group head="How it's going">
        {s.waiting ? <Row icon="library" title={`${waiting(s.waiting)} for subtitles`} sub={`See them in the library${s.service === 'fine' && !s.locked.length ? '. movo looks for them by itself' : ''}`} onPress={() => { show({ ...EVERYTHING, subtitles: true }); router.navigate('/library'); }} />
          : later ? <Row icon="check" tone="ready" title="Nothing is waiting" sub="movo leaves the titles from before alone" />
          : <Row icon="check" tone="ready" title="Nothing is missing" sub={`Every title has ${spoken(s)} subtitles, or speaks the language`} />}
        {later && <Switched title={`Also for the ${many(s.oldCount, 'title')} without any`} sub={`${s.oldCount === 1 ? 'It was' : 'They were'} here before movo looked for subtitles`} on={s.old} onChange={(old) => save.mutate({ old })} />}
        {l && <Row icon="list" title="What happened" sub={l.undone ? 'Everything was taken back' : `${l.title.name}${l.episode ? `, episode ${l.episode}` : ''}, ${lower(ago(l.at))}`} onPress={() => router.push(sheet('subtitle-history'))} />}
      </Group>
      <Credit of={s} />
    </>
  );
}

function Trouble({ of: s, onAgain }: { of: SubtitleSettings; onAgain: () => void }) {
  const router = useRouter(), [said, put] = useBeside(), check = useSettingsCall('POST', '/site/check', (now) => { if (now.service === 'away') put('Still no answer'); }), from = s.since ? `Since ${since(s.since)}. ` : '';
  return (
    <>
      {s.service === 'refused' && s.keyRefused && <Note tone="need" title={`${SERVICE} doesn't accept the key`} actions={!s.keyFixed && <Button main onPress={onAgain}>Change the key</Button>}>{`${from}${s.keyFixed ? 'The key was given when movo was started, so it can only be changed there.' : 'movo needs another one from their page.'} ${waiting(s.waiting)} until then.`}</Note>}
      {s.service === 'refused' && !s.keyRefused && <Note tone="need" title={`${SERVICE} doesn't let movo in`} actions={<Button main onPress={onAgain}>Sign in again</Button>}>{`${from}The password was probably changed there. ${waiting(s.waiting)} until you sign in again.`}</Note>}
      {s.service === 'away' && <Note tone="run" title={`${SERVICE} doesn't answer`} actions={<Button busy={check.isPending} onPress={() => check.mutate()}>{check.isPending ? 'Trying' : said || 'Try now'}</Button>}>{`${from}movo tries again every half hour, and nothing is lost.${problem(check.error) ? ` ${problem(check.error)}` : ''}`}</Note>}
      {s.service === 'usedUp' && <Note tone="run" title={usedUp(s)}>{`${goesOn(s.goesOnAt, true)}. What somebody asked for comes first.`}</Note>}
      {s.locked.map((f) => <Note key={f.path} tone="need" title="movo can't save next to your films" actions={<Button main onPress={() => router.push(sheet('locked', f.path))}>See how to fix it</Button>}>{`It may look in ${f.path}, but not write. ${many(f.titles, 'title')} ${f.titles === 1 ? 'has' : 'have'} subtitles waiting.`}</Note>)}
    </>
  );
}
