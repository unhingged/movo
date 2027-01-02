import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { api, keep, problem } from '@/api/client';
import { againSubs, path, spot as fields, undoSubs, useDetail, useLookNow, useMySubs, useOffers, useTell, type Spot } from '@/api/subs';
import { useSeason } from '@/api/titles';
import type { SaveTiming, SayWrong, SubtitleDone, SubtitleOffer, SubtitlePiece, SubtitleReason, SubtitleWrong, TimingView, TitleLanguage, TitleSubtitles, WordSpan, WrongAnswered } from '@/api/types';
import { Button, Empty, Group, Load, Note, Pick, Row, Seg, Sheet, Switched, Tag, toast } from '@/kit';
import { ago, CORNER, Icon, list, many, mix, T, useColours, type IconName } from '@/look';
import { Ticks } from '../seasons';
import { Label } from '../sheets';
import { Badge, Credit, End, Still, Ticked } from './pieces';
import { day, film, fine, fits, goesOn, got, lower, names, seconds, SERVICE, state, usedUp, WAY, when, type Seen } from './words';

/* Everything about the subtitles of one title, after web/src/slices/subtitles. One sheet, and each window in it knows where it leads. A file of somebody's own, and the sign-in, are for a browser. */

export type On = 'all' | 'one' | 'eps' | 'wrong' | 'pick' | 'time' | 'add';
export interface Open { on: On; lang?: string; spot?: Spot | null; said?: Said }
interface Said { title: string; text: string }
type Go = (to: Open) => void;
interface OneProps { of: TitleSubtitles; lang: TitleLanguage; spot: Spot | null; piece: SubtitlePiece; seen: Seen; go: Go; back: () => void }

export function Windows({ t, seen, from }: { t: TitleSubtitles; seen: Seen; from: Open }) {
  const router = useRouter(), [pile, setPile] = useState<Open[]>([from]), at = pile.at(-1)!, all = useMySubs().data?.all, spot = at.spot ?? null, first = pile.length < 2;
  const go: Go = (to) => setPile((p) => { const i = p.findIndex((x) => x.on === to.on && x.lang === to.lang && x.spot?.episode === to.spot?.episode && x.spot?.season === to.spot?.season); return i >= 0 ? [...p.slice(0, i), to] : [...p, to]; }), back = () => (first ? router.back() : setPile((p) => p.slice(0, -1)));
  // Done closes it all. Only from an episode it goes back to the others, or somebody would have to find the place again
  const inner = !first && at.on === 'one' && !!spot, leave = inner ? 'Back' : 'Done', close = inner ? back : () => router.back();
  const l = t.languages.find((x) => x.language.code === at.lang), code = l?.language ?? all?.find((x) => x.code === at.lang);
  if (at.on === 'add' && !seen.viewer) return <Add of={t} seen={seen} go={go} back={back} />;
  if (at.on === 'all' || at.on === 'add' || !code) return <Sheet title="Subtitles" cancel={leave} onCancel={close}><All of={t} seen={seen} go={go} /></Sheet>;
  // A language that nobody here has yet
  const none = (season: number | null, episode: number | null): SubtitlePiece => ({ season, episode, state: seen.view.service === 'off' ? 'off' : 'older', step: null, found: null, from: null, fit: null, movedBy: null, at: null, sounds: false, foreign: false, tries: 0, passedOver: 0, lastAt: null, nextAt: null, mine: false, saidBy: null, file: null });
  const lang: TitleLanguage = l ?? { language: code, home: false, mine: false, told: false, pieces: t.languages[0]!.pieces.map((p) => none(p.season, p.episode)) };
  if (at.on === 'eps') return <Sheet key="eps" title={`${code.name} subtitles`} cancel={leave} onCancel={close}><Eps of={t} lang={lang} seen={seen} go={go} /></Sheet>;
  const piece = lang.pieces.find((p) => (p.season ?? 0) === (spot?.season ?? 0) && (p.episode ?? 0) === (spot?.episode ?? 0)) ?? lang.pieces[0];
  if (!piece) return <Sheet title="Subtitles" cancel={leave} onCancel={close}><All of={t} seen={seen} go={go} /></Sheet>;
  const one = { of: t, lang, spot, piece, seen, go, back };
  if (at.on === 'wrong' && !seen.viewer) return <Wrong {...one} />;
  if (at.on === 'time' && !seen.viewer) return <Time {...one} />;
  if (at.on === 'pick' && seen.admin) return <Offers {...one} />;
  return <Sheet key={`${at.lang}-${spot?.season}-${spot?.episode}`} title={`${code.name} subtitles`} cancel={leave} onCancel={close}>{spot && <WhatFor id={t.titleId} spot={spot} />}<One {...one} said={at.said} /></Sheet>;
}

function WhatFor({ id, spot: s }: { id: string; spot: Spot }) {
  const name = useSeason(id, s.season).data?.find((e) => e.number === s.episode)?.name;
  return <T kind="small" tone="label2" style={{ marginHorizontal: 4, marginBottom: 14 }}>{`Episode ${s.episode} of season ${s.season}${name ? `, ${name}` : ''}`}</T>;
}

// ---------- Every language ----------

function All({ of: t, seen: s, go }: { of: TitleSubtitles; seen: Seen; go: Go }) {
  const mine = useMySubs().data, ser = t.kind === 'series';
  return (
    <Group foot={`${mine && !mine.same ? `You read ${names(s.view.mine)}.` : `movo gets ${names(s.view.home)} for everybody here.`} You switch them on and off while you watch.`}>
      {t.languages.map((l) => (ser ? <Several key={l.language.code} of={l} seen={s} go={go} /> : <Single key={l.language.code} of={l} seen={s} go={go} />))}
      {!s.viewer && <Row icon="plus" title="Another language" onPress={() => go({ on: 'add' })} />}
    </Group>
  );
}
function Single({ of: { language: l, pieces }, seen, go }: { of: TitleLanguage; seen: Seen; go: Go }) {
  const s = state(pieces[0]!, l.name, seen);
  return <Row img={<Badge code={l.code} tone={s.tone} />} title={l.name} sub={s.sub} label={`${l.name}, ${s.word}. ${s.sub}`} trail={<Tag tone={s.tone} icon={s.icon}>{s.word}</Tag>} onPress={() => go({ on: 'one', lang: l.code })} />;
}
function Several({ of: { language: l, pieces }, seen, go }: { of: TitleLanguage; seen: Seen; go: Go }) {
  const here = pieces.filter(got).length, gone = pieces.length - here, off = pieces.filter((p) => p.state === 'wrong').length, busy = pieces.some((p) => p.state === 'looking'), none = !here && pieces.every((p) => p.state === 'notNeeded'), s = none ? state(pieces[0]!, l.name, seen) : null;
  if (s) return <Row img={<Badge code={l.code} />} title={l.name} sub={s.sub} trail={<Tag tone={s.tone} icon={s.icon}>{s.word}</Tag>} />;
  const says = gone ? `${here} of ${many(pieces.length, 'episode')}` : `All ${many(pieces.length, 'episode')}`, [tone, icon, word] = busy ? ['run', 'search', 'Looking'] as const : off ? ['need', 'warn', `${off} out of step`] as const : gone ? ['off', 'clock', `${gone} missing`] as const : ['ready', 'check', 'All here'] as const;
  return <Row img={<Badge code={l.code} tone={off ? 'need' : gone ? undefined : 'ready'} />} title={l.name} label={`${l.name}, ${says}, ${word}`} trail={<Tag tone={tone} icon={icon}>{word}</Tag>} onPress={() => go({ on: 'eps', lang: l.code })}
    sub={<View style={{ gap: 6 }}><T kind="small" tone="label2">{says}</T><Ticks high={12} percent={50} of={pieces.map((p) => (p.state === 'wrong' ? 'missing' : p.state === 'looking' ? 'onTheWay' : got(p) ? 'here' : 'soon'))} /></View>} />;
}
/** From one language to all of them. */
function Others({ of: t, go }: { of: TitleSubtitles; go: Go }) {
  return <Group><Row icon="captions" title={`All subtitles of this ${t.kind === 'series' ? 'series' : 'film'}`} sub={list(t.languages.filter((l) => l.pieces.some(got)).map((l) => l.language.name)) || 'None yet'} onPress={() => go({ on: 'all' })} /></Group>;
}

// ---------- The episodes of a series in one language ----------

/** Each one counts, because the service hands them out one at a time. */
function Eps({ of: t, lang: { language: l, pieces }, seen: s, go: to }: { of: TitleSubtitles; lang: TitleLanguage; seen: Seen; go: Go }) {
  const look = useLookNow(t.titleId), seasons = [...new Set(pieces.map((p) => p.season!))], [picked, setPicked] = useState<number>(), at = picked ?? pieces.find((p) => !got(p) || p.state === 'wrong')?.season ?? seasons[0]!, called = useSeason(t.titleId, at).data;
  const eps = pieces.filter((p) => p.season === at), gone = eps.filter((p) => !got(p) && p.state !== 'notNeeded'), busy = eps.some((p) => p.state === 'looking'), left = s.view.left, n = Math.min(gone.length, left ?? gone.length), go = gone.length > 0 && !s.viewer && ((s.view.service === 'fine' && n > 0) || busy);
  return (
    <>
      {problem(look.error) && <Note tone="fail" title={problem(look.error)!} />}
      {seasons.length > 1 && <View style={{ marginBottom: 18 }}>{seasons.length < 6 ? <View style={{ width: seasons.length * (seasons.length > 2 ? 56 : 90) + 6, maxWidth: '100%' }}><Seg label="Season" items={seasons.map((x) => [String(x), seasons.length > 2 ? String(x) : `Season ${x}`])} value={String(at)} onChange={(x) => setPicked(Number(x))} /></View> : <Pick label="Season" wide items={seasons.map((x) => [String(x), `Season ${x}`])} value={String(at)} onChange={(x) => setPicked(Number(x))} />}</View>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginHorizontal: 4, marginBottom: 14 }}>
        <View style={{ flexShrink: 1 }}><T kind="strong">{gone.length ? `${many(gone.length, 'episode')} without` : 'Every episode has them'}</T><T kind="small" tone="label2">{gone.length ? `${eps.length - gone.length} of ${eps.length} in season ${at} are here` : `Season ${at}, ${many(eps.length, 'episode')}`}</T></View>
        {go && <Button icon={busy ? undefined : 'search'} busy={busy || look.isPending} onPress={() => look.mutate({ lang: l, season: at, episodes: null })}>{busy ? 'Looking' : n === 1 ? 'Get it' : n === 2 && gone.length === 2 ? 'Get both' : `Get ${n}`}</Button>}
      </View>
      <Group>
        {eps.map((p) => {
          const y = state(p, l.name, s), ok = got(p) && p.state !== 'wrong', name = called?.find((e) => e.number === p.episode)?.name ?? `Episode ${p.episode}`;
          return <Row key={p.episode} low chevron={false} img={<View style={{ minWidth: 26 }}><T num tone="label2" center>{p.episode}</T></View>} title={name} sub={ok ? undefined : y.sub} label={`Episode ${p.episode}, ${name}. ${ok ? 'Here' : `${y.word}. ${y.sub}`}`} trail={ok ? <Icon name="check" size={18} tone="ready" bold={2.6} /> : <Tag tone={y.tone} icon={y.icon}>{y.word}</Tag>} onPress={() => to({ on: 'one', lang: l.code, spot: { season: p.season!, episode: p.episode! } })} />;
        })}
      </Group>
      {go && !busy && <End>{`Each episode counts as 1${left == null ? '' : ` of the ${left} left today`}.${gone.length > n ? ' movo gets the rest on the next days.' : ''}`}</End>}
      <Others of={t} go={to} />
    </>
  );
}

// ---------- One language of one film or episode ----------

function One(p: OneProps & { said?: Said }) {
  if (p.piece.state === 'looking') return <Looking {...p} />;
  return got(p.piece) ? <Here {...p} /> : <Gone {...p} />;
}

function Looking({ of: t, piece: x }: OneProps) {
  const at = ['asking', 'comparing', 'saving'].indexOf(x.step ?? 'asking'), is = (i: number) => (i < at ? 'ok' : i === at ? 'run' : '');
  return <><Ticked of={[{ text: `Asking ${SERVICE}`, say: at > 0 && x.found ? `${x.found} found` : undefined, state: is(0) }, { text: 'Comparing them with this copy', state: is(1) }, { text: `Putting them next to the ${film(t.kind)}`, state: is(2) }]} /><View style={{ height: 12 }} /><End>You can close this. movo carries on.</End></>;
}

function Here({ of: t, lang: { language: l }, spot, piece: x, seen: s, said, go }: OneProps & { said?: Said }) {
  const router = useRouter(), lines = useDetail(t.titleId, l.code, spot, x).data?.lines, [i, setI] = useState(0), of = film(t.kind), st = state(x, l.name, s), inside = x.state === 'inside', words = !lines || lines.length > 0;
  const drop = useMutation({ mutationFn: () => api<SubtitleDone>('DELETE', path(t.titleId, l.code, '', spot)), onSuccess: async (d) => { router.back(); await againSubs(); toast(`The ${l.name} subtitles are gone`, undoSubs(d.undo), 'captions'); } });
  return (
    <>
      {said && <Note tone="ready" title={said.title}>{said.text}</Note>}
      {problem(drop.error) && <Note tone="fail" title={problem(drop.error)!} />}
      {words && <Still id={t.titleId} at={spot} kind={t.kind} line={lines?.[i % lines.length] ?? { at: 0, text: '' }} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 12, marginBottom: 18 }}><Tag tone={st.tone} icon={st.icon}>{st.word}</Tag>{(lines?.length ?? 0) > 1 && <Button icon="refresh" onPress={() => setI(i + 1)}>Another line</Button>}</View>
      <Group>
        <Row title="Do they fit?" sub={fits(x, t.kind)} />
        <Row title="Where are they from?" sub={inside ? `Inside the ${of}` : `${x.from ? WAY[x.from] : `Next to the ${of}`}${x.from === 'service' ? ` at ${SERVICE}` : ''}${x.at ? `, ${when(x.at)}` : ''}`} />
        {s.admin && !inside && x.file && <Row title="The file" sub={x.file} />}
      </Group>
      {!s.viewer && (
        <Group>
          <Row icon="warn" title="Something is wrong with them" sub={inside ? `Not this ${of}, or a bad translation` : `Out of step, strange letters, or not this ${of}`} onPress={() => go({ on: 'wrong', lang: l.code, spot })} />
          {s.admin && s.view.service !== 'off' && <Row icon="list" title="Choose others by hand" sub={`See what else there is in ${l.name}`} onPress={() => go({ on: 'pick', lang: l.code, spot })} />}
          {s.admin && !inside && <Row icon="trash" title="Remove them" sub={`The ${of} stays as it is`} chevron={false} onPress={() => drop.mutate()} />}
        </Group>
      )}
      {!spot && <Others of={t} go={go} />}
      {(x.from === 'service' || x.from === 'hand') && <Credit />}
    </>
  );
}

type Why = [tone: 'need' | undefined, title: string, text: string, act?: ReactNode];
function Gone({ of: t, lang: { language: l, told }, spot, piece: x, seen: s, go }: OneProps) {
  const router = useRouter(), look = useLookNow(t.titleId), tell = useTell(t.titleId, l.code), of = film(t.kind), v = s.view, can = v.service === 'fine' && v.left !== 0, may = !s.viewer, saved = x.state === 'notSaved', settings = <Button onPress={() => { router.back(); router.push('/subtitles'); }}>Open Subtitles</Button>;
  const now = () => look.mutate({ lang: l, episodes: spot ? [spot.episode] : null, season: spot?.season ?? null }), wrong = problem(look.error) ?? problem(tell.error), sorry = wrong ? <Note tone="fail" title={wrong} /> : null;
  const other = v.home.find((h) => h.code !== l.code && fine(t.languages.find((y) => y.language.code === h.code)?.pieces.find((y) => y.season === x.season && y.episode === x.episode)));
  if (x.state === 'notNeeded') return <>{sorry}<Note title={`The ${of} speaks ${l.name}`} actions={may && can && <Button icon="search" busy={look.isPending} onPress={now}>Get them anyway</Button>}>{`So movo doesn't get ${l.name} subtitles for it. If somebody needs them anyway, get them here.`}</Note></>;
  const why = ((): Why => {
    switch (x.state) {
      case 'older': return [undefined, "movo doesn't get these by itself", may && can ? 'If you want them, it can look now.' : ''];
      case 'notSaved': return ['need', 'Found, but not saved', s.admin ? 'movo may look in this folder, but not write. The subtitles wait until it can. In a browser, movo shows how to fix it.' : `movo can't write in this folder. ${v.boss} got a message and can fix it.`];
      case 'noneYet': return [undefined, `No good ${l.name} ones yet`, `movo asked ${x.tries > 1 ? `${x.tries} times, the last time ${x.lastAt ? lower(ago(x.lastAt)) : 'today'}` : 'once'}. ${x.passedOver ? `There ${x.passedOver === 1 ? "was 1, but it doesn't" : `were ${x.passedOver}, but they don't`} fit this ${of}. ` : ''}It looks again ${day(x.nextAt)}, and then every week.`];
      case 'off': return [undefined, 'movo has nowhere to look', s.admin ? `Connect ${SERVICE} once, and movo gets subtitles for everything by itself.` : `${v.boss} can connect ${SERVICE}. Until then there is only what comes with a film.`, s.admin && settings];
      case 'away': return [undefined, `${SERVICE} doesn't answer`, 'Nothing is lost. movo tries again every half hour and gets them then.'];
      case 'refused': return v.keyRefused ? ['need', `${SERVICE} doesn't accept the key`, s.admin ? 'movo needs another one from their page.' : `${v.boss} got a message and has to change it.`, s.admin && settings] : ['need', `${SERVICE} doesn't let movo in`, s.admin ? 'The password was probably changed there.' : `${v.boss} got a message and has to sign in again.`, s.admin && settings];
      case 'usedUp': return [undefined, usedUp(v), `${v.most ? `${SERVICE} gives this home ${v.most} a day. ` : ''}${goesOn(v.goesOnAt)}, and starts with what somebody asked for.`];
      default: return [undefined, `No ${l.name} subtitles yet`, `${state(x, l.name, s).sub}. If you can't wait, it can look now.`];
    }
  })();
  return (
    <>
      {sorry}
      <Note tone={why[0]} title={why[1]} actions={why[3] || undefined}>{why[2]}</Note>
      {other && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 4, marginBottom: 16 }}><Icon name="check" size={16} tone="ready" bold={2.6} /><T kind="small" tone="label2" style={{ flex: 1 }}>{`There are ${other.name} ones, and they fit.`}</T></View>}
      {may && can && !saved && <View style={{ marginTop: 2, marginBottom: 20, alignItems: 'flex-start' }}><Button main icon="search" busy={look.isPending} onPress={now}>{x.state === 'noneYet' ? 'Look again now' : 'Look now'}</Button></View>}
      {may && (
        <Group>
          <Switched icon="bell" title="Tell me when they're here" on={told} onChange={(on) => tell.mutate(on)} />
          {s.admin && can && <Row icon="list" title="Choose by hand" sub="See everything there is, also what movo passed over" onPress={() => go({ on: 'pick', lang: l.code, spot })} />}
        </Group>
      )}
      {!spot && <Others of={t} go={go} />}
    </>
  );
}

// ---------- Something is wrong with them ----------

const WHAT: [SubtitleWrong, string, string][] = [['step', "They're out of step", 'The words come too early or too late'], ['letters', 'Some letters look wrong', 'An õ where an ő should be'], ['other', "They don't belong to this", 'Another film, episode or language'], ['poor', 'The translation is bad', 'Hard to follow, or made by a machine']];
/** Each answer leads to something movo does at once. */
function Wrong({ of: t, lang: { language: l }, spot, piece: x, go, back }: OneProps) {
  // What is inside the video file, movo doesn't change. It can only put others next to it
  const inside = x.state === 'inside', all = inside ? WHAT.slice(2) : WHAT, [what, setWhat] = useState<SubtitleWrong>(all[0]![0]);
  const send = useMutation({
    mutationFn: () => api<WrongAnswered>('POST', path(t.titleId, l.code, '/wrong'), { what, ...fields(spot) } satisfies SayWrong),
    onSuccess: async ({ outcome, letters, piece }) => {
      // The answer already says how it is now, so the window doesn't wait for the page behind it
      await keep(['subtitles', 'title', t.titleId], { ...t, languages: t.languages.map((y) => (y.language.code === l.code ? { ...y, pieces: y.pieces.map((p) => (p.season === x.season && p.episode === x.episode ? piece : p)) } : y)) });
      go({ on: 'one', lang: l.code, spot, said: outcome === 'fixed' ? { title: 'The letters are right now', text: `${letters} were wrong. õ is ő again, and û is ű.` } : outcome === 'right' ? { title: 'movo finds no wrong letters', text: 'If they still look wrong, choose others.' } : outcome === 'noted' ? { title: 'movo wrote it down', text: 'It looks for others as soon as it may ask again. These stay until then.' } : undefined });
      void againSubs();
    },
  });
  return (
    <Sheet title="What is wrong?" cancel="Cancel" onCancel={back} ok={inside ? 'Find others' : 'Fix it'} busy={send.isPending} onOk={() => (what === 'step' ? go({ on: 'time', lang: l.code, spot }) : send.mutate())}>
      {problem(send.error) && <Note tone="fail" title={problem(send.error)!} />}
      <Group>{all.map(([k, title, sub]) => <Row key={k} chosen={k === what} title={title} sub={sub} onPress={() => setWhat(k)} />)}</Group>
      <End>{inside ? `These are part of the video file, and movo doesn't change that. It looks for others and puts them next to the ${film(t.kind)}.` : 'movo keeps what was there, so nothing gets lost.'}</End>
    </Sheet>
  );
}

// ---------- Choosing by hand ----------

const WHY: Record<SubtitleReason['tone'], [IconName, 'ready' | 'label2' | 'fail']> = { good: ['check', 'ready'], know: ['info', 'label2'], bad: ['close', 'fail'] };
function Offers({ of: t, lang: { language: l }, spot, piece: x, seen: s, back }: OneProps) {
  const router = useRouter(), c = useColours(), can = s.view.service === 'fine' && s.view.left !== 0, offers = useOffers(t.titleId, l.code, spot, can), title = `Choose ${l.name} subtitles`;
  const take = useMutation({ mutationFn: (o: SubtitleOffer) => api<SubtitleDone>('POST', path(t.titleId, l.code, `/offers/${encodeURIComponent(o.id)}`, spot)), onSuccess: async (d) => { router.back(); await againSubs(); toast(`${l.name} subtitles are next to the ${film(t.kind)}`, undoSubs(d.undo), 'captions'); } });
  if (!can && !take.isPending) return <Sheet title={title} cancel="Cancel" onCancel={back}><Note title="movo can't get any right now">{`${state({ ...x, state: s.view.service === 'fine' ? 'usedUp' : s.view.service }, l.name, s).sub}.`}</Note></Sheet>;
  return (
    <Sheet title={title} cancel="Cancel" onCancel={back}>
      {problem(take.error) && <Note tone="fail" title={problem(take.error)!} />}
      <Load of={offers}>
        {({ offers: all, noneFits, left }) => (all.length ? (
          <>
            <T kind="small" tone="label2" style={{ marginHorizontal: 4, marginBottom: 14 }}>{noneFits ? 'Nothing fits well. These are the ones movo passed over, and why.' : 'The best one is on top. Under each you see why it fits, or why not.'}</T>
            <Group>
              {all.map((o) => (
                <View key={o.id} style={{ paddingHorizontal: 14, paddingVertical: 14, gap: 8 }}>
                  <T kind="strong">{o.title}</T>
                  {(o.best && !noneFits || o.taken) && <View style={{ flexDirection: 'row', gap: 8 }}>{o.best && !noneFits && <Tag tone="ready" icon="star">Best</Tag>}{o.taken && <Tag tone="ready" icon="check">Here now</Tag>}</View>}
                  {o.why.map((w) => <View key={w.text} style={{ flexDirection: 'row', gap: 8 }}><View style={{ paddingTop: 3 }}><Icon name={WHY[w.tone][0]} size={14} tone={WHY[w.tone][1]} bold={2.6} /></View><T kind="small" style={{ flex: 1, color: w.tone === 'bad' ? c.label : c.label2 }}>{w.text}</T></View>)}
                  {!o.taken && <View style={{ alignItems: 'flex-start', marginTop: 4 }}><Button busy={take.isPending && take.variables.id === o.id} disabled={take.isPending} label={`Use the one: ${lower(o.title)}`} onPress={() => take.mutate(o)}>Use this</Button></View>}
                </View>
              ))}
            </Group>
            <End>{`Each one you use counts as 1 of the ${left} left today.`}</End>
            <Credit />
          </>
        ) : <Empty icon="captions" title={`No ${l.name} ones yet`}>{`Nobody has made any for this ${film(t.kind)}.`}</Empty>)}
      </Load>
    </Sheet>
  );
}

// ---------- Out of step ----------

const MOST = 60, tenth = (n: number) => Math.round(n * 10) / 10, right_ = (d: number) => Math.abs(d) < 0.15, off = (d: number) => `${seconds(d)} ${d > 0 ? 'too late' : 'too early'}`;
/** movo lays the words under other subtitles of the same film that fit, and moves them until both begin together. Without others, only Earlier and Later are left. */
function Time({ of: t, lang: { language: l }, spot, seen: s, go, back }: OneProps) {
  const router = useRouter(), asked = useQuery({ queryKey: ['subtitle-timing', t.titleId, l.code, spot?.season, spot?.episode], queryFn: () => api<TimingView>('GET', path(t.titleId, l.code, '/timing', spot)), staleTime: Infinity, gcTime: 0, retry: false }), v = asked.data, of = v?.against, best = v ? tenth(-v.move) || 0 : 0, drifts = !!v && v.stretch !== 1;
  // by: what somebody moves, in seconds. More than 0 is earlier. It starts where the words are, and then they go to where movo found they belong
  const [by, setBy] = useState(0), [found, setFound] = useState(false), [was, setWas] = useState(false), [far, setFar] = useState(1);
  useEffect(() => { if (!of) return; const wait = setTimeout(() => { setBy(best); setFound(true); }, 420); return () => clearTimeout(wait); }, [v]);
  const stretch = v && found ? v.stretch : 1, now = was ? 0 : by, late = best - now, fit = right_(late) && !(drifts && (was || !found)), step = of ? 0.1 : far, move = (n: number) => { setFound(true); setBy(tenth(by + n)); }, after = async (d: SubtitleDone, text: string) => { router.back(); await againSubs(); toast(text, undoSubs(d.undo), 'captions'); };
  const save = useMutation({ mutationFn: () => api<SubtitleDone>('PUT', path(t.titleId, l.code, '/timing'), { move: -by, stretch, ...fields(spot) } satisfies SaveTiming), onSuccess: (d) => after(d, of && right_(best - by) ? 'They fit now' : 'The new timing is saved') });
  const still = useMutation({ mutationFn: () => api<SubtitleDone>('POST', path(t.titleId, l.code, '/timing/still', spot), fields(spot)), onSuccess: (d) => after(d, `${s.view.boss} gets a message`) }), wrong = problem(save.error) ?? problem(still.error);
  const hand = <View style={{ flexDirection: 'row', gap: 10 }}><Button wide style={{ flex: 1 }} disabled={was || by + step > MOST} onPress={() => move(step)}>Earlier</Button><Button wide style={{ flex: 1 }} disabled={was || by - step < -MOST} onPress={() => move(-step)}>Later</Button></View>;
  const head = (title: string, text: string) => <View accessibilityLiveRegion="polite" style={{ marginHorizontal: 4, marginBottom: 16 }}><T kind="head">{title}</T><T kind="small" tone="label2" style={{ marginTop: 3 }}>{text}</T></View>;
  return (
    <Sheet title="Out of step" cancel="Cancel" onCancel={back} ok={v ? 'Save' : undefined} busy={save.isPending} off={!by && stretch === 1} onOk={() => save.mutate()}>
      {wrong && <Note tone="fail" title={wrong} />}
      {asked.error ? <Note tone="fail" title={problem(asked.error) ?? ''} actions={<Button onPress={() => void asked.refetch()}>Try again</Button>} /> : !v ? (
        <><T kind="small" tone="label2" style={{ marginHorizontal: 4, marginBottom: 14 }}>This takes a few seconds.</T><Ticked of={[{ text: `Comparing them with other subtitles of this ${film(t.kind)}`, state: 'run' }]} /></>
      ) : of ? (
        <>
          {head(!best && !drifts && !by ? 'movo finds nothing to move' : fit ? 'Now they fit' : drifts && was ? 'They drift apart during the film' : was ? `They came ${off(late)}` : off(late), `${fit ? v.after : now === 0 && (was || !drifts) ? v.before : v.counts[Math.round((-now - v.countsFrom) * 10)] ?? 0} of ${v.lines} lines begin together with the ${of.name} ones.`)}
          <Lanes view={v} by={now} stretch={was ? 1 : stretch} fit={fit} name={l.name} of={of.name} says={fit ? `The words begin together with the ${of.name} ones` : `The words come ${off(late)}`} />
          <View style={{ gap: 12, marginBottom: 12 }}><Seg label="Compare" items={[['was', 'Before'], ['now', 'After']]} value={was ? 'was' : 'now'} onChange={(k) => setWas(k === 'was')} />{hand}</View>
          <End>Earlier and Later move the words by a tenth of a second.</End>
        </>
      ) : (
        <>
          {head(by ? `${seconds(by)} ${by > 0 ? 'earlier' : 'later'}` : 'There is nothing to compare with', 'Watch a scene. When the words come too late, press Earlier. When they come too early, press Later.')}
          <View style={{ gap: 12, marginBottom: 20 }}><Seg label="How far" items={[['1', 'A second'], ['0.1', 'A tenth']]} value={String(far)} onChange={(k) => setFar(Number(k))} />{hand}</View>
        </>
      )}
      {v && <View style={{ alignItems: 'flex-start' }}>{s.admin ? <Button onPress={() => go({ on: 'pick', lang: l.code, spot })}>Choose others instead</Button> : <Button busy={still.isPending} onPress={() => still.mutate()}>It's still wrong</Button>}</View>}
    </Sheet>
  );
}

function Lanes({ view: v, by, stretch, fit, name, of, says }: { view: TimingView; by: number; stretch: number; fit: boolean; name: string; of: string; says: string }) {
  // Made for another speed, they drift. On a stretch this short that is the same as one more move
  const c = useColours(), wide = v.to - v.from, moved = ((v.from + v.to) / 2) * (stretch - 1) - by, lane = (all: WordSpan[], shift: number, ink: string) => <View style={{ height: 36, overflow: 'hidden' }}>{all.map((x, i) => <View key={i} style={{ position: 'absolute', top: 7, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: ink, backgroundColor: mix(ink, c.card, 0.26), left: `${((x.at + shift - v.from) / wide) * 100}%`, width: `${(x.long / wide) * 100}%` }} />)}</View>;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={says} style={{ flexDirection: 'row', gap: 14, paddingVertical: 16, paddingLeft: 16, marginBottom: 16, borderRadius: CORNER.card(16), backgroundColor: c.card, overflow: 'hidden' }}>
      <View style={{ gap: 6 }}>{[of, name].map((x) => <View key={x} style={{ height: 36, justifyContent: 'center' }}><T kind="tiny" tone="label2" maxFontSizeMultiplier={1.5}>{x}</T></View>)}</View>
      <View style={{ flex: 1, gap: 6 }}>{lane(v.others, 0, c.label2)}{lane(v.words, moved, fit ? c.ready : c.need)}</View>
    </View>
  );
}

// ---------- One more language ----------

function Add({ of: t, seen: s, go, back }: { of: TitleSubtitles; seen: Seen; go: Go; back: () => void }) {
  const has = t.languages.map((l) => l.language.code), all = [...useMySubs().data?.all ?? []].filter((l) => !has.includes(l.code)).sort((a, b) => a.name.localeCompare(b.name)), [picked, setPicked] = useState<string>(), l = all.find((x) => x.code === picked) ?? all[0], look = useLookNow(t.titleId), v = s.view, can = v.service === 'fine' && v.left !== 0, ser = t.kind === 'series';
  if (!l) return <Sheet title="Another language" cancel="Cancel" onCancel={back}><Note title="Every language is here already" /></Sheet>;
  const piece = { ...t.languages[0]!.pieces[0]!, state: v.service === 'fine' ? 'usedUp' : v.service } as const, first = t.languages[0]?.pieces[0]?.season ?? 1;
  return (
    <Sheet title="Another language" cancel="Cancel" onCancel={back} ok="Look for them" off={!can} busy={look.isPending} onOk={() => look.mutate({ lang: l, season: ser ? first : null, episodes: null }, { onSuccess: () => go({ on: ser ? 'eps' : 'one', lang: l.code }) })}>
      {problem(look.error) && <Note tone="fail" title={problem(look.error)!} />}
      <Label>Language</Label><Pick label="Language" wide value={l.code} onChange={setPicked} items={all.map((x) => [x.code, x.name])} />
      <View style={{ height: 8 }} />
      <End>{can ? `Only for this ${ser ? 'series' : 'film'}. ${ser ? 'Each episode' : 'It'} counts as 1${v.left == null ? '' : ` of the ${v.left} left today`}.` : `movo can't look right now. ${state(piece, l.name, s).sub}.`}</End>
    </Sheet>
  );
}
