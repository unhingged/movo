import { router } from 'expo-router';
import { View } from 'react-native';
import { short } from '@/api/address';
import { problem, runs, useMe, usePerson, useReach } from '@/api/client';
import { signOutOf } from '@/api/door';
import { forget } from './opened';
import { useMyNews, useMyReads, useSubtitlesView } from '@/api/mine';
import { ROLE, useAccount } from '@/api/people';
import { switchTo, useSession } from '@/api/session';
import type { MySubtitles } from '@/api/types';
import { called, canChoose } from '@/faces/regulars';
import { useWorn } from '@/faces/wish';
import { homeName } from '@/phone/door/home';
import { useStockLine } from '@/phone/downloads/room';
import { readsSay, useReads } from '@/phone/subtitles/reads';
import { HAS_SHELF, showOnHome, useShelfOn } from '@/shelf/shelf';
import { B } from './stage/B';
import { Face } from './stage/Face';
import { Group, Row } from './stage/lists';
import { Note } from './stage/Note';
import { letPlay, letSound, OWN_SWITCH, usePreviews, useSoundOn } from './stage/previews';
import { C, INSET, pt } from './stage/pt';
import { Room } from './stage/Room';
import { openSheet, question, Sheet } from './stage/Sheet';
import { Sign } from './stage/Sign';
import { Spot } from './stage/Spot';
import { Title, W } from './stage/W';
import { Says, Soon } from './ways';

/** The account, as far as it is about this TV. Words and passwords are typed on the phone. */
export function Account() {
  const me = usePerson(), worn = useWorn(me), away = useReach() === 'gone', { base, seats } = useSession(), boss = runs(me) && !away, name = homeName(useMe().data?.serverName, useMyNews().data?.owner), room = useStockLine(), here = useAccount().data?.devices.find((d) => d.here)?.name;
  const shelf = useShelfOn(), plays = usePreviews(), loud = useSoundOn();
  const service = useSubtitlesView().data?.service, reads = !!service && service !== 'off', mine = useMyReads(reads).data;
  const off = async () => { if (await question({ title: `Sign ${me.name} out on this TV?`, text: 'Everything they watched and asked for stays. To come back they need their phone, or their password.', ok: 'Sign out' })) { forget(me.id); await signOutOf(me.id); } };
  return (
    <Room deep aside={
      <View pointerEvents="none" accessible accessibilityLabel={`${me.name}. ${ROLE[me.role].mine}`} style={{ position: 'absolute', left: pt(40), width: pt(300), top: pt(182), alignItems: 'center' }}>
        <Face of={me} size={150} /><Title size={28.5} high={33} tight={-0.04} style={{ marginTop: pt(20), textAlign: 'center' }}>{me.name}</Title><W size={14.5} high={19} weight="500" tone="label2" center style={{ marginTop: pt(2) }}>{ROLE[me.role].mine}</W>
      </View>
    }>
      <View style={{ marginLeft: pt(340), paddingTop: pt(4) }}>
        {away && <Note tone="need" title="Out of reach">movo doesn't answer right now. It tries again by itself.</Note>}
        <Group after={18}>
          <Row high={50} first icon="people" title="Somebody else is watching" sub={seats.length > 1 ? 'Change the person without a password' : 'Sign somebody in beside you'} onPress={() => void switchTo(null)} />
          {canChoose(me) && !away && <Row high={50} icon="edit" title="Picture" sub={called(worn, me.name)} onPress={() => router.push('/picture' as never)} />}
          {reads && !away && <Row high={50} icon="captions" title="What I read" sub={readsSay(mine)} onPress={() => openSheet(() => <Reads />)} />}
        </Group>
        {boss && <Group head="Running movo" after={18}>
          <Row high={50} icon="health" title="Health" sub="Is everything well at home" onPress={() => router.push('/health' as never)} />
          <Row high={50} icon="disk" title="Storage" sub={room} onPress={() => router.push('/storage' as never)} />
        </Group>}
        <Group after={18}>
          <Row high={50} icon="home" title={name} sub={short(base ?? '')} />
          <Row high={50} icon="tv" title="This TV" sub={here} />
          {HAS_SHELF && <Row high={50} icon="film" title="Show films on the Home Screen" sub="While movo's icon is chosen there" toggle={shelf} onPress={() => showOnHome(!shelf)} />}
          {OWN_SWITCH && <Row high={50} icon="film" title="Play previews" sub="At the top of Home, when you rest on a title" toggle={plays} onPress={() => letPlay(!plays)} />}
          {plays && <Row high={50} icon="wave" title="Sound of previews" sub="When a preview plays by itself" toggle={loud} onPress={() => letSound(!loud)} />}
          <Row high={50} icon="signout" title="Sign out on this TV" sub="Your phone and the browser stay signed in" chevron={false} onPress={() => void off()} />
        </Group>
        <W size={11.5} high={15} weight="500" tone="label2" style={{ marginHorizontal: pt(4) }}>Your name, email and password, and what reaches you, are changed on the phone or in a browser.</W>
      </View>
    </Room>
  );
}

function Reads() {
  const mine = useMyReads();
  return <Sheet title="What I read" close="Done">{mine.data ? <Languages of={mine.data} /> : mine.error ? <Note tone="fail" title={problem(mine.error) ?? "movo doesn't answer"} /> : <Soon />}</Sheet>;
}
function Languages({ of }: { of: MySubtitles }) {
  const r = useReads(of);
  return (
    <>
      {r.wrong && <Note tone="fail" title={r.wrong} after={14} />}
      <View accessibilityLabel="Languages" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: pt(8) }}>
        {r.all.map((l, i) => <Word key={l.code} first={!i} on={l.on} hint={l.alone ? 'At least one stays' : undefined} onPress={l.flip}>{l.name}</Word>)}
        {r.more && <Word icon onPress={r.more}>More languages</Word>}
      </View>
      <W size={11.5} high={15} weight="500" tone="label2" style={{ marginHorizontal: pt(4), marginTop: pt(10), marginBottom: pt(9.5) }}>{r.says}</W>
      <Group><Row high={50} title="Describe sounds for me" sub="A door slams, music plays" toggle={r.sounds} onPress={() => r.setSounds(!r.sounds)} /></Group>
      {r.same && <View style={{ flexDirection: 'row', marginBottom: pt(10) }}><B icon="home" busy={r.same.busy} onPress={r.same.press}>Same as the home</B></View>}
      <Says>movo starts with the language you chose last. You change it while you watch.</Says>
    </>
  );
}
/** One of many words that are on or off. */
function Word({ children, on, icon, first, hint, onPress }: { children: string; on?: boolean; icon?: boolean; first?: boolean; hint?: string; onPress: () => void }) {
  return <Spot look="button" round={pt(23)} role={icon ? 'button' : 'checkbox'} state={icon ? undefined : { checked: !!on }} first={first} label={children} hint={hint} ground={on ? C.fill2 : C.fill} edge={on ? `inset 0 0 0 ${pt(1)}px rgba(255,255,255,.55)` : INSET} onPress={onPress} inner={{ height: pt(46), flexDirection: 'row', alignItems: 'center', gap: pt(5), paddingHorizontal: pt(18) }}>{(on || icon) && <Sign name={icon ? 'plus' : 'check'} size={14} bold={3} />}<W size={14.5} high={19} weight="600">{children}</W></Spot>;
}
