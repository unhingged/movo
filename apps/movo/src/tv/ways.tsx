import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { api, problem, queries, runs, usePerson } from '@/api/client';
import { again, failed, useBetter, useTitleAsk, useWrong } from '@/api/requests';
import { useHelp } from '@/api/subs';
import { useTitleView } from '@/api/titles';
import type { AskAnswer, OfferView, OldFile, SwapCopy, TitleAsk, WrongKind } from '@/api/types';
import { Poster, say, toast } from '@/kit';
import { gb, list, many } from '@/look';
import { useAsking } from '@/phone/find/asking';
import { aboutOf } from '@/phone/find/facts';
import { cap, country, length } from '@/phone/find/words';
import { replaceOld } from '@/phone/requests/old';
import { mins, minutes, res, sound, tag, WRONG } from '@/phone/requests/words';
import { B } from './stage/B';
import { frame } from './stage/keep';
import { Group, Pill, Row, usePlace } from './stage/lists';
import { Note } from './stage/Note';
import { C, pt } from './stage/pt';
import { openSheet, question, Sheet } from './stage/Sheet';
import { Sign } from './stage/Sign';
import { Spot } from './stage/Spot';
import { Quiet, QuietGroup, Said } from './stage/Quiet';
import { useInk, W } from './stage/W';
import { openSubs } from './subs';

export { openSubs };
/** One request. */
export const openRequest = (id: string) => router.push(`/request/${encodeURIComponent(id)}` as never);

/** Something is on its way, in a sheet: about as many lines as there will be. */
export const Soon = ({ lines = 3, high = 50 }: { lines?: number; high?: number }) => <Quiet><Said wide={330} style={{ marginBottom: pt(16) }} /><QuietGroup lines={lines} high={high} img={null} after={10} wide={460} /></Quiet>;
export const Says = ({ children, inset = 4, after = 16 }: { children: ReactNode; inset?: number; after?: number }) => <W size={14.5} high={19} weight="500" tone="label2" style={{ marginHorizontal: pt(inset), marginBottom: pt(after) }}>{children}</W>;
const shut = () => frame.shut();

// ---------- Asking ----------

/** "Ask for it": a sheet over the page. seasons: chosen already. */
export const openAsk = (id: string, seasons?: number[]) => void openSheet(() => <Ask id={id} seasons={seasons} />);
function Ask({ id, seasons }: { id: string; seasons?: number[] }) {
  const a = useAsking(id, seasons, shut), t = a.t;
  if (!t) return <Sheet title={a.title} reads>{a.q.error ? <Note tone="fail" title={failed(a.q.error) ?? "movo doesn't answer"} /> : <Soon />}</Sheet>;
  return (
    <Sheet title={a.title} close={a.ok ? 'Cancel' : 'Close'} reads={!a.ok} main={a.ok ? { label: a.ok, first: true, busy: a.busy, off: a.off, onPress: () => void a.send() } : null}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(14), marginBottom: pt(18) }}>
        <Poster id={t.titleId} title={t.titleName} quiet round={pt(8)} style={{ width: pt(64) }} /><View style={{ flex: 1 }}><W size={14.5} high={19} weight="700">{t.titleName}</W><AskFacts of={t} /></View>
      </View>
      {a.wrong && <Note tone="fail" title={a.wrong} after={14} />}
      {a.note ? <Note tone={a.note.tone} title={a.note.title} after={8}>{a.note.text}</Note> : <W size={11.5} high={15} weight="500" tone="label2" style={{ marginBottom: pt(a.seasons.length || a.quality ? 14 : 10) }}>{a.says}</W>}
      {a.seasons.length > 0 && (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: pt(4), marginBottom: pt(10) }}><W size={14.5} high={19} weight="600" accessibilityRole="header">Seasons</W></View>
          <Group>
            {a.flipAll && <Row title={a.full ? 'Choose none' : 'Choose all'} chevron={false} onPress={a.flipAll} />}
            {a.seasons.map((s) => <Row key={s.number} title={`Season ${s.number}`} sub={many(s.episodes, 'episode')} img={<Tick on={s.tick} off={s.off} />} trail={s.here ? <Pill tone="ready">Already here</Pill> : s.off ? <Pill>Asked for</Pill> : undefined} role="checkbox" state={{ checked: s.tick }} chevron={false} old={s.off} label={`Season ${s.number}, ${many(s.episodes, 'episode')}${s.here ? ', already here' : s.off ? ', asked for' : ''}`} onPress={s.off ? undefined : () => a.flip(s.number)} />)}
          </Group>
        </>
      )}
      {a.quality && <Field name="Quality" value={a.quality.all.find((x) => x.id === a.quality!.value)?.name ?? ''} about={cap(a.quality.all.find((x) => x.id === a.quality!.value)?.text ?? '')} all={a.quality.all.map((x) => ({ id: x.id, name: x.name, sub: cap(x.text) }))} at={a.quality.value} onChange={a.quality.choose} />}
      {a.folder && <Field name="Folder" value={a.folder.all.find((x) => x.id === a.folder!.value)?.name ?? ''} about={a.folder.all.find((x) => x.id === a.folder!.value)?.path} all={a.folder.all.map((x) => ({ id: x.id, name: x.name, sub: x.path }))} at={a.folder.value} onChange={a.folder.choose} />}
    </Sheet>
  );
}
function AskFacts({ of: t }: { of: TitleAsk }) {
  const v = useTitleView(t.titleId).data, n = t.seasons.filter((s) => s.number > 0).length, words = [t.year && String(t.year), n > 0 ? many(n, 'season') : v?.minutes && length(v.minutes), v?.genres.join(', ')].filter((x): x is string => !!x);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: pt(14) }}>
      {words.map((w) => <W key={w} size={15} high={20} tone="label2">{w}</W>)}
      {v?.rating != null && <View accessible accessibilityLabel={`Rated ${v.rating.toFixed(1)} of 10`} style={{ flexDirection: 'row', alignItems: 'center', gap: pt(4) }}><Sign name="star" size={14} solid tone="label2" /><W size={11.5} high={15} weight="500" tone="label2">{v.rating.toFixed(1)}</W></View>}
    </View>
  );
}
export function Tick({ on, off, round }: { on: boolean; off?: boolean; round?: boolean }) {
  const c = useInk();
  return <View style={{ width: pt(24), height: pt(24), borderRadius: pt(round ? 12 : 7), alignItems: 'center', justifyContent: 'center', backgroundColor: on ? (off ? c.fill2 : c.label) : 'transparent', borderWidth: on ? 0 : pt(1.5), borderColor: c.label3 }}>{on && <Sign name="check" size={15} bold={3} color={off ? c.label2 : c.label === '#111316' ? '#ffffff' : '#111316'} />}</View>;
}

interface Choice { id: string; name: string; sub?: string }
/** One of several, in a sheet of its own: a list that drops down can't be opened with a remote. */
export const choose = (title: string, all: Choice[], at: string, onChange: (id: string) => void) => openSheet(() => <Sheet title={title} close="Cancel"><Group>{all.map((x) => <Row key={x.id} first={x.id === at} title={x.name} sub={x.sub || undefined} chosen={x.id === at} onPress={() => { shut(); onChange(x.id); }} />)}</Group></Sheet>);
function Field({ name, value, about, all, at, onChange }: { name: string; value: string; about?: string; all: Choice[]; at: string; onChange: (id: string) => void }) {
  return (
    <View style={{ marginBottom: pt(18) }}>
      <W size={14.5} high={19} weight="600" accessible={false} style={{ marginBottom: pt(7) }}>{name}</W>
      <Spot look="row" round={pt(15)} ground="#27292e" edge={`inset 0 0 0 ${pt(1)}px ${C.label3}`} label={`${name}: ${value}`} hint="Opens the choices" onPress={() => choose(name, all, at, onChange)} inner={{ height: pt(50), flexDirection: 'row', alignItems: 'center', paddingLeft: pt(14), paddingRight: pt(8) }}><W size={14.5} high={19} weight="500" numberOfLines={1} style={{ flex: 1 }}>{value}</W><Sign name="updown" size={20} /></Spot>
      {!!about && <W size={11.5} high={15} weight="500" tone="label2" style={{ marginTop: pt(7) }}>{about}</W>}
    </View>
  );
}

// ---------- More about it ----------

export const openAbout = (id: string) => void openSheet(() => <About id={id} />);
function Fact({ of, children }: { of: string; children: string }) {
  const { i } = usePlace();
  return <View accessible accessibilityLabel={`${of}: ${children}`} style={{ minHeight: pt(62), flexDirection: 'row', alignItems: 'center', paddingHorizontal: pt(18), paddingVertical: pt(10) }}>{i > 0 && <View style={{ position: 'absolute', left: pt(14), right: 0, top: 0, height: pt(0.5), backgroundColor: C.sep }} />}<W size={14.5} high={19} weight="500" tone="label2" style={{ width: pt(126) }}>{of}</W><W size={14.5} high={19} weight="600" style={{ flex: 1 }}>{children}</W></View>;
}
function About({ id }: { id: string }) {
  const q = useTitleView(id), t = q.data, at = t?.streaming, rows = t ? aboutOf(t) : [];
  return (
    <Sheet title={t ? `More about ${t.name}` : 'More about it'} reads>
      {!t ? (q.error ? <Note tone="fail" title={failed(q.error) ?? "movo doesn't answer"} /> : <Soon />) : rows.length ? <Group>{rows.map(([k, v]) => <Fact key={k} of={k}>{v}</Fact>)}</Group> : <Note title="Nothing more is known yet">The movie database fills up when the day comes closer.</Note>}
      {at && at.services.length > 0 && <Group style={{ marginTop: pt(13) }} head="Also streaming on" foot={`This comes from ${at.credit}.`}><Row icon="tv" title={list(at.services.map((s) => s.name))} sub={`With a subscription or for free, in ${country(at.country)}`} /></Group>}
    </Sheet>
  );
}

// ---------- Something is wrong, and another copy ----------

export const openWrong = (id: string, season: number | null = null) => void openSheet(() => <What id={id} season={season} />);
function What({ id, season }: { id: string; season: number | null }) {
  const admin = runs(usePerson()), w = useWrong(id).data, [kind, setKind] = useState<WrongKind>('language'), other = admin && kind === 'other', help = useHelp(id), helps = kind === 'subtitles' ? help : null, send = useMutation({ mutationFn: () => api('POST', '/wrong', { titleId: id, kind }), onSuccess: () => { void again(); shut(); toast('Sent. You hear when there is another copy'); } });
  if (!w) return <Sheet title="What is wrong?" reads><Soon /></Sheet>;
  const go = () => { if (helps) { shut(); openSubs(id, helps); } else if (admin) { shut(); openBetter(id, season, kind); } else send.mutate(); };
  return (
    <Sheet title="What is wrong?" close="Cancel" main={other ? null : { label: helps ? 'Go on' : admin ? 'Find another copy' : 'Send', busy: send.isPending, onPress: go }}>
      <Says>{helps ? `movo helps you with that right now. The ${id.startsWith('m-') ? 'film' : 'series'} stays as it is.` : other ? 'Say what it is on the phone or in a browser. Then movo files it under the right title.' : admin ? 'movo then looks for a copy without this problem.' : `${w.boss} gets a message and can find another copy.`}</Says>
      {problem(send.error) && <Note tone="fail" title={problem(send.error)!} after={14} />}
      <Group>{(Object.keys(WRONG) as WrongKind[]).map((k, i) => <Row key={k} first={!i} chosen={k === kind} title={WRONG[k][0]} sub={WRONG[k][1]} onPress={() => setKind(k)} />)}</Group>
    </Sheet>
  );
}

export const openBetter = (id: string, season: number | null = null, kind: WrongKind | null = null) => void openSheet(() => <Better id={id} season={season} kind={kind} />);
/** season is the one the page shows. Without it, somebody chooses here. */
function Better({ id, season: at, kind }: { id: string; season: number | null; kind: WrongKind | null }) {
  const here = useTitleAsk(id, true).data?.seasons.filter((s) => s.here > 0).map((s) => s.number) ?? [], [picked, setPicked] = useState<number>(), known = at != null && here.includes(at), season = known ? at : picked ?? here.at(-1) ?? null, copies = useBetter(id, season, kind), b = copies.data, named = (n: number) => (n ? `Season ${n}` : 'Specials');
  const swap = useMutation({ mutationFn: ({ o, old }: { o: OfferView; old: OldFile | null }) => api<AskAnswer>('POST', `/requests/title/${encodeURIComponent(id)}/better`, { offerId: o.id, season, kind, old } satisfies SwapCopy), onSuccess: (_, { o }) => { void queries.invalidateQueries({ queryKey: ['titles'] }); void again(); shut(); say({ text: `Getting the ${res(o.facts.resolution) || 'other'} one, ${gb(o.size)}`, sign: 'download' }); } });
  const get = async (o: OfferView, old: OldFile | null) => { if (!old || await question(replaceOld(old))) swap.mutate({ o, old }); };
  return (
    <Sheet title="Find another copy" close="Done" reads={!b?.offers.length && !(here.length > 1 && !known)}>
      {here.length > 1 && !known && <Field name="Season" value={named(season ?? 0)} all={here.map((n) => ({ id: String(n), name: named(n) }))} at={String(season)} onChange={(s) => setPicked(Number(s))} />}
      {problem(swap.error) && <Note tone="fail" title={problem(swap.error)!} after={14} />}
      {!b ? (copies.error ? <Note tone="fail" title={failed(copies.error) ?? "movo doesn't answer"} /> : <Soon />) : (
        <>
          <Says>{`${season ? `For season ${season}. ` : ''}You have ${[res(b.haveResolution), gb(b.haveSize)].filter(Boolean).join(', ')}${b.haveLanguages.length ? `, with ${list(b.haveLanguages)} sound` : ''}. ${b.old ? "You had it before movo. Once the new one is in its place, movo deletes it, and this can't be undone." : !b.stays ? 'It stays until the new one is complete.' : season == null ? 'It was there before movo, so it stays where it is, beside the new one.' : 'Files that were there before movo stay where they are, beside the new ones.'}`}</Says>
          {b.offers.length > 0 ? <Group head={b.language ? `With ${b.language} sound` : 'What the indexers have'}>{b.offers.map((o, i) => { const m = minutes(o.size, b.speed); return <Row key={o.id} title={tag(o)} sub={[gb(o.size), sound(o.facts), m && `ready in ${mins(m)}`].filter(Boolean).join(', ')} trail={<B first={!i} busy={swap.isPending && swap.variables.o.id === o.id} disabled={swap.isPending} label={`Get ${tag(o)}, ${gb(o.size)}`} onPress={() => void get(o, b.old)}>Get this</B>} />; })}</Group>
            : b.looking ? <Soon /> : <Note tone="run" title="Nothing better right now">{b.language ? `No copy with ${b.language} sound is out there. movo looks again every few hours.` : 'You have the best copy movo can find.'}</Note>}
        </>
      )}
    </Sheet>
  );
}
