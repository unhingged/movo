import { useMutation } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { short } from '@/api/address';
import { problem, queries, runs, usePerson, useReach } from '@/api/client';
import { deleteAccount, saveAccount, savePassword, useMyNews, useMyReads, useNews, useSubtitlesView } from '@/api/mine';
import { goTo } from '@/api/move';
import { EMAIL, leastOf, ROLE, useAccount } from '@/api/people';
import { rename, useSession } from '@/api/session';
import type { MyNews, MySubtitles, NewsTopic } from '@/api/types';
import { canChoose, called } from '@/faces/regulars';
import { useWorn } from '@/faces/wish';
import { Button, Field, Group, Load, Note, Press, Row, Seg, Sheet, Switched, toast, useNext } from '@/kit';
import { haptic, Icon, LIFT, SIZE, T, useColours, useDark } from '@/look';
import { Chip, Chips } from '@/phone/parts/Chip';
import { farewell } from '@/phone/door/parts';
import { Choose } from '@/phone/faces/Choose';
import { MyFace } from '@/phone/faces/MyFace';
import { gone } from '@/phone/find/left';
import { Devices, leaveHere } from '@/phone/parts/Devices';
import { CopyRow } from '@/phone/parts/Share';
import { Strong, weak } from '@/phone/parts/Strong';
import { useReads } from '@/phone/subtitles/reads';

type What = 'me' | 'picture' | 'name' | 'email' | 'password' | 'news' | 'reads' | 'delete';

/** Everything about your own account that is changed in a sheet: /sheet/account?what=email */
export default function AccountSheet() {
  const { what = 'name', from } = useLocalSearchParams<{ what?: What; from?: 'me' }>(), router = useRouter();
  return what === 'me' ? <Me /> : what === 'picture' ? <Choose onBack={from ? () => router.replace({ pathname: '/sheet/account', params: { what: from } }) : undefined} /> : what === 'email' ? <Email /> : what === 'password' ? <Password /> : what === 'news' ? <News /> : what === 'reads' ? <Reads /> : what === 'delete' ? <Delete /> : <Name />;
}

/** The account on a tablet: at the end of its side list, over whatever is open, as in the browser. From here one sheet leads to the next. */
function Me() {
  const router = useRouter(), account = useAccount(), worn = useWorn(usePerson()), { homes } = useSession(), away = useReach() === 'gone', service = useSubtitlesView().data?.service, reads = !!service && service !== 'off', go = (what: What) => (away ? undefined : () => router.replace({ pathname: '/sheet/account', params: { what, ...(what === 'picture' ? { from: 'me' } : {}) } }));
  return (
    <Sheet title="Account" cancel="Done">
      <Load of={account}>{({ person: p, hasPassword, devices }) => { const sorted = [...devices].sort((a, b) => Number(b.here) - Number(a.here)); return (
        <>
          {away && <Note tone="need" title="Out of reach">Changes have to wait until this tablet reaches movo.</Note>}
          <View style={{ alignItems: 'center', paddingTop: 4, paddingBottom: 20 }}>
            <MyFace of={p} size={88} pencil={30} right={-3} bottom={-1} onPress={canChoose(p) ? go('picture') : undefined} />
            <T kind="name" center accessibilityRole="header" style={{ marginTop: 12, fontSize: 22, lineHeight: 28 }}>{p.name}</T>
            <T tone="label2" center>{`${ROLE[p.role].mine}${p.via === 'jellyfin' ? ', signs in with Jellyfin' : ''}`}</T>
          </View>
          <Group>
            {canChoose(p) && !away && <Row icon="edit" title="Picture" sub={called(worn, p.name)} onPress={go('picture')} />}
            <Row icon="person" title="Name" sub={p.name} onPress={go('name')} />
            <Row icon="mail" title="Email" sub={p.email ?? 'None. Add one to choose a new password yourself.'} onPress={go('email')} />
            {hasPassword && <Row icon="key" title="Change password" onPress={go('password')} />}
            <Row icon="bell" title="What reaches me" sub="By phone, by email or not at all" onPress={go('news')} />
            {reads && <Row icon="captions" title="What I read" sub="The languages of your subtitles" onPress={go('reads')} />}
            {!away && <Row icon="tv" title="Let a TV in" sub="With the code that the TV shows" onPress={() => router.replace('/sheet/tv')} />}
          </Group>
          {homes.length > 0 && <Group head="Other homes">{homes.map((h) => { const there = h.name ?? short(h.base); return <Row key={h.base} icon="home" title={there} sub={h.role ? ROLE[h.role].mine : short(h.base)} onPress={() => { haptic.choose(); router.back(); void goTo(h.base).then(() => toast(`You're at ${there} now`)); }} />; })}</Group>}
          <Devices mine may={!away} head="Signed in on" path="/account/devices" devices={sorted.length > 5 ? sorted.slice(0, 4) : sorted} />
          {sorted.length > 5 && <Group><Row icon="list" title={`All ${sorted.length} devices`} onPress={() => { router.back(); router.push('/devices'); }} /></Group>}
          <View style={{ gap: 10, marginBottom: 8 }}>
            <Button wide icon="signout" onPress={() => void leaveHere(p.via === 'jellyfin')}>Sign out</Button>
            {!away && <Button wide plain danger onPress={go('delete')}>Delete my account</Button>}
          </View>
        </>
      ); }}</Load>
    </Sheet>
  );
}

function Name() {
  const me = usePerson(), router = useRouter(), [name, setName] = useState(me.name), typed = name.trim(), same = typed === me.name;
  const save = useMutation({ mutationFn: () => saveAccount({ name: typed, email: me.email }), onSuccess: async () => { haptic.done(); await rename(me.id, typed); router.back(); }, onError: haptic.wrong }), go = () => { if (typed && !same && !save.isPending) save.mutate(); };
  return (
    <Sheet title="Name" ok="Save" busy={save.isPending} off={!typed || same} onOk={go}>
      {problem(save.error) && <Note tone="fail" title={problem(save.error)!} />}
      <Field first label="Name" value={name} onChange={setName} auto="name" go="go" onGo={go} error={problem(save.error, 'name')} help="The household sees it on your requests, and you sign in with it." />
    </Sheet>
  );
}

function Email() {
  const me = usePerson(), router = useRouter(), [email, setEmail] = useState(me.email ?? ''), [bad, setBad] = useState(false), typed = email.trim(), same = typed === (me.email ?? '');
  const save = useMutation({ mutationFn: () => saveAccount({ name: null, email: typed || null }), onSuccess: () => { haptic.done(); router.back(); }, onError: haptic.wrong });
  const go = () => { if (same || save.isPending) return; const whole = !typed || EMAIL.test(typed); setBad(!whole); if (whole) save.mutate(); else haptic.wrong(); };
  return (
    <Sheet title="Email" ok="Save" busy={save.isPending} off={same} onOk={go}>
      {problem(save.error) && <Note tone="fail" title={problem(save.error)!} />}
      <Field first label="Email" value={email} onChange={(v) => { setEmail(v); setBad(false); }} auto="email" hint="name@example.com" go="go" onGo={go} error={bad ? "This isn't a whole address yet. It looks like name@example.com." : problem(save.error, 'email')}
        help="To choose a new password yourself, and for the news you ask for. Only whoever runs movo can see it. Leave it empty to have none." />
    </Sheet>
  );
}

function Password() {
  // Whoever owns movo opens everything with it, so movo asks for a longer one
  const me = usePerson(), least = leastOf(me.role), router = useRouter(), next = useNext(), [current, setCurrent] = useState(''), [password, setPassword] = useState(''), ready = !!current && !weak(password, me.name, least);
  const save = useMutation({ mutationFn: () => savePassword(current, password), onSuccess: () => { haptic.done(); router.back(); toast('The password is changed'); }, onError: haptic.wrong }), go = () => { if (ready && !save.isPending) save.mutate(); };
  return (
    <Sheet title="Password" ok="Save" busy={save.isPending} off={!ready} onOk={go}>
      {problem(save.error) && <Note tone="fail" title={problem(save.error)!} />}
      <Field first secret label="Password now" value={current} onChange={setCurrent} auto="password" go="next" onGo={next.go} error={problem(save.error, 'current')} />
      <Field secret ref={next.ref} label="New password" value={password} onChange={setPassword} auto="new" go="go" onGo={go} error={problem(save.error, 'password')} />
      <Strong password={password} name={me.name} least={least} />
      <T kind="small" tone="label2" center style={{ marginBottom: 8 }}>Your other devices are signed out.</T>
    </Sheet>
  );
}

function Delete() {
  const me = usePerson(), account = useAccount().data, boss = useMyNews().data?.owner, jellyfin = me.via === 'jellyfin';
  const go = useMutation({ mutationFn: deleteAccount, onSuccess: async () => { haptic.done(); farewell.gone = true; await gone(); queries.clear(); }, onError: haptic.wrong });
  if (me.role === 'owner') return <Sheet title="Delete my account" cancel="Done"><T style={{ marginBottom: 12 }}>You run this server, and movo needs somebody who does. To hand it over, open movo in the browser, go to People, choose somebody and press Hand movo to them. Or take movo off the computer, which removes every account.</T></Sheet>;
  return (
    <Sheet title="Delete my account" ok="Delete" danger busy={go.isPending} off={account?.mayLeave === false} onOk={() => go.mutate()}>
      {problem(go.error) && <Note tone="fail" title={problem(go.error)!} />}
      <T style={{ marginHorizontal: 4, marginBottom: 16 }}>{`It happens right away and can't be undone. ${boss || 'Whoever runs movo'} would have to invite you again.`}</T>
      <Group>
        <Row icon="trash" title="Goes away" sub={`Your name, ${me.email ? 'email, ' : ''}${jellyfin ? '' : 'password, '}notifications, waiting requests, what you were watching, and every device you're signed in on`} />
        <Row icon="library" title="Stays" sub={`Movies and series that are already in the library${jellyfin ? ', and your Jellyfin account' : ''}`} />
      </Group>
    </Sheet>
  );
}

// ---------- What I read ----------

/* Ten that many people read. The rest comes with More languages */

function Reads() {
  const mine = useMyReads();
  return <Sheet title="What I read" cancel="Done"><Load of={mine}>{(m) => <Languages of={m} />}</Load></Sheet>;
}

function Languages({ of: m }: { of: MySubtitles }) {
  const { wrong, all, more, says, sounds, setSounds, same } = useReads(m);
  return (
    <>
      {wrong && <Note tone="fail" title={wrong} />}
      <Chips label="Languages">
        {all.map(({ code, name, on, alone, flip }) => <Chip key={code} on={on} disabled={alone} onPress={flip}>{name}</Chip>)}
        {more && <Chip icon="plus" onPress={more}>More languages</Chip>}
      </Chips>
      <T kind="small" tone="label2" style={{ marginHorizontal: 4, marginTop: 12, marginBottom: 20 }}>{says}</T>
      <Group><Switched title="Describe sounds for me" sub="A door slams, music plays" on={sounds} onChange={setSounds} /></Group>
      {same && <View style={{ marginTop: -10, marginBottom: 12 }}><Button icon="home" busy={same.busy} onPress={same.press}>Same as the home</Button></View>}
      <T kind="small" tone="label2" style={{ marginHorizontal: 4, marginBottom: 8 }}>movo starts with the language you chose last. You change it while you watch.</T>
    </>
  );
}

// ---------- What reaches me ----------

const TOPIC: Partial<Record<NewsTopic, [title: string, sub?: string]>> = {
  asked: ['Somebody asks for something', 'With Approve and Decline on the phone'],
  stuck: ['Something needs me', 'A full disk, a stuck download, a file to check'],
  approved: ['My request is approved or declined'],
  ready: ['What I asked for is ready'],
  signIn: ['I sign in on a new device', "So you notice when it isn't you"],
  password: ['My password is changed', 'Always by email, to be safe'],
};
const bare = (address: string) => address.replace(/^https?:\/\//, '').replace(/\/$/, '');

function News() {
  const mine = useMyNews();
  return <Sheet title="What reaches me" cancel="Done"><Load of={mine}>{(m) => <Choices of={m} />}</Load></Sheet>;
}

function Choices({ of }: { of: MyNews }) {
  const [wrong, setWrong] = useState<string>(), { now: m, save: put } = useNews(of, (e) => setWrong(problem(e))), save: typeof put = (...x) => { setWrong(undefined); put(...x); }, run = runs(usePerson()), [topic, setTopic] = useState(false), some = !!(m.phones ?? m.ntfy), own = !!m.ntfy && (m.own || !m.phones), server = own ? m.ntfy : m.phones;
  const can = { phone: some && m.phoneOn, email: m.emailWorks && !!m.email }, open = m.phoneOn && !!m.topic && !!server && (topic || !!m.ntfy);
  const why = [
    !can.phone && (some ? 'Phone is empty until you switch it on above.' : `Phone is empty because ${run ? 'notifications are off on this server.' : `${m.owner} hasn't switched it on.`}`),
    !can.email && (m.emailWorks ? 'Email is empty until you add your address.' : `Email is empty because ${run ? "it isn't set up on this server." : `${m.owner} hasn't set it up.`}`),
  ].filter(Boolean).join(' ');
  return (
    <>
      {wrong && <Note tone="fail" title={wrong} />}
      {m.emailWorks && <Mail now={m.email} />}
      {some && <Group>
        {some && <Switched icon="phone" title="My phone" sub={m.phoneOn ? 'Through the ntfy app' : 'Hears nothing yet'} on={m.phoneOn} onChange={(phoneOn) => { setTopic(phoneOn); save({ phoneOn }); }} />}
        {some && m.phoneOn && !open && <Row icon="qr" title="My topic" sub="What the ntfy app asks for" onPress={() => setTopic(true)} />}
      </Group>}
      {open && <Group head="On my phone, through" foot={own ? 'In the ntfy app, tap the plus and paste both.' : 'In the ntfy app, tap the plus and paste the topic.'}>
        {m.phones && m.ntfy && <View style={{ padding: 10 }}><Seg label="Which server" items={[['', bare(m.phones)], ['1', 'Our own server']]} value={own ? '1' : ''} onChange={(v) => save({ own: v === '1' })} /></View>}
        <CopyRow label="My topic" text={m.topic!} />
        {own && <CopyRow label="Server" text={server!} />}
      </Group>}
      <Table foot={why}>
        {m.choices.map((c) => TOPIC[c.topic] && (
          <Topic key={c.topic} title={TOPIC[c.topic]![0]} sub={TOPIC[c.topic]![1]}>
            {c.always ? <><Fixed icon="minus" label={`${TOPIC[c.topic]![0]}: never by phone`} /><Fixed icon="lock" label={`${TOPIC[c.topic]![0]}: always by email`} /></>
              : (['phone', 'email'] as const).map((by) => <Tick key={by} label={`${TOPIC[c.topic]![0]}, by ${by}`} on={can[by] && c[by]} off={!can[by]} onPress={() => save({ choice: { topic: c.topic, [by]: !c[by] } })} />)}
          </Topic>
        ))}
      </Table>
    </>
  );
}

/** The address where news go. Save comes when there is something to save. */
function Mail({ now }: { now: string | null }) {
  const [email, setEmail] = useState(now ?? ''), typed = email.trim(), whole = !typed || EMAIL.test(typed), other = typed !== (now ?? '');
  const save = useMutation({ mutationFn: () => saveAccount({ name: null, email: typed || null }), onSuccess: haptic.done, onError: haptic.wrong }), go = () => { if (whole && other && !save.isPending) save.mutate(); };
  return <Field label="My email" value={email} onChange={(v) => { setEmail(v); save.reset(); }} auto="email" hint="you@example.com" go="done" onGo={go} error={problem(save.error, 'email') ?? problem(save.error) ?? (typed.length > 5 && /\s|@.*@/.test(typed) ? "This isn't an email address yet." : undefined)} end={other && whole ? <Button busy={save.isPending} onPress={go}>Save</Button> : undefined} help="movo uses it only to write to you, and Resend delivers it. Leave it empty if you don't want email." />;
}

const CELL = 64;
function Table({ foot, children }: { foot?: string; children: ReactNode }) {
  const c = useColours(), head = (icon: 'phone' | 'mail', text: string) => <View style={{ width: CELL, alignItems: 'center', gap: 2 }}><Icon name={icon} size={17} tone="label2" /><T kind="tiny" tone="label2" maxFontSizeMultiplier={1.3} numberOfLines={1}>{text}</T></View>;
  return (
    <View style={{ marginBottom: 16 }}>
      <T kind="head" style={{ marginHorizontal: 4, marginBottom: 10 }}>Tell me when</T>
      <View style={{ backgroundColor: c.card, borderRadius: SIZE.card, overflow: 'hidden', boxShadow: LIFT.card[useDark() ? 'dark' : 'light'] }}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingRight: 6, paddingTop: 10, paddingBottom: 6 }}>{head('phone', 'Phone')}{head('mail', 'Email')}</View>
        {children}
      </View>
      {!!foot && <T kind="small" tone="label2" style={{ marginHorizontal: 4, marginTop: 10 }}>{foot}</T>}
    </View>
  );
}
function Topic({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  const c = useColours();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingLeft: 14, paddingRight: 6, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.sep }}>
      <View style={{ flex: 1, paddingRight: 6 }}><T style={{ fontWeight: '600' }}>{title}</T>{sub && <T kind="tiny" tone="label2">{sub}</T>}</View>
      {children}
    </View>
  );
}
function Tick({ label, on, off, onPress }: { label: string; on: boolean; off: boolean; onPress: () => void }) {
  const c = useColours();
  return (
    <Press role="checkbox" label={label} state={{ checked: on }} disabled={off} onPress={() => { haptic.choose(); onPress(); }} style={{ width: CELL, height: 48 }}>
      <View style={{ height: 48, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.4 : 1 }}><View style={{ width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.key : 'transparent', borderWidth: on ? 0 : 1, borderColor: c.label3 }}>{on && <Icon name="check" size={17} color={c.onkey} bold={3} />}</View></View>
    </Press>
  );
}
const Fixed = ({ icon, label }: { icon: 'minus' | 'lock'; label: string }) => <View accessible accessibilityLabel={label} style={{ width: CELL, height: 48, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={18} tone="label2" /></View>;
