import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api, problem, queries, runs, usePerson } from '@/api/client';
import { again, useBetter, useTitleAsk, useWrong } from '@/api/requests';
import { useHelp } from '@/api/subs';
import { useTitleView } from '@/api/titles';
import type { AskAnswer, OfferView, OldFile, SwapCopy, TitleAsk, WrongKind } from '@/api/types';
import { ask as sure, Button, Group, Load, Note, Pick, Poster, Press, Row, Sheet, Tag, toast, Waiting } from '@/kit';
import { DROID } from '@/kit/Droid';
import { gb, haptic, Icon, list, many, say as saying, T, useColours, usePad } from '@/look';
import { replaceOld } from '@/phone/requests/old';
import { mins, minutes, res, sound, tag, WRONG } from '@/phone/requests/words';
import { useAsking } from './asking';
import { Credits } from './below';
import { Means, Table } from './Details';
import { Facts as Known } from './face';
import { H2 } from './heads';
import { cap, length } from './words';

export interface Of { id: string; seasons?: number[]; season?: number | null; kind?: WrongKind | null }

// ---------- Asking, after web/src/slices/requests/AskFor.tsx ----------

/** Asking for a movie or for seasons. Whoever runs movo just gets it. */
export function Ask({ id, seasons }: Of) {
  const router = useRouter(), c = useColours(), pad = usePad(), a = useAsking(id, seasons, () => router.back()), t = a.t;
  if (!t) return <Sheet title={a.title}><Load of={a.q}>{() => null}</Load></Sheet>;
  return (
    <Sheet title={a.title} cancel={a.ok ? 'Cancel' : 'Close'} ok={a.ok ?? undefined} busy={a.busy} off={a.off} onOk={a.send}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 }}>
        <Poster id={t.titleId} title={t.titleName} size="m" quiet /><View style={{ flex: 1 }}><T kind="strong">{t.titleName}</T><Facts t={t} /></View>
      </View>
      {a.wrong && <Note tone="fail" title={a.wrong} />}
      {a.note ? <Note tone={a.note.tone} title={a.note.title}>{a.note.text}</Note> : <T kind={pad ? 'body' : 'small'} tone="label2" style={{ marginBottom: pad ? 18 : 14 }}>{a.says}</T>}
      {a.seasons.length > 0 && (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 4, minHeight: 36, marginBottom: 2 }}><T kind="strong" accessibilityRole="header">Seasons</T>{a.flipAll && <Button plain onPress={a.flipAll} style={DROID && { marginRight: -20 }}>{a.full ? 'Choose none' : 'Choose all'}</Button>}</View>
          <Group>
            {a.seasons.map(({ number: n, episodes, here, off, tick }) => (
              <Press key={n} role="checkbox" state={{ checked: tick, disabled: off }} disabled={off} round={12} sink={1} label={`Season ${n}, ${many(episodes, 'episode')}${here ? ', already here' : off ? ', asked for' : ''}`} onPress={() => { haptic.choose(); a.flip(n); }}>
                <View style={{ minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingVertical: 10 }}>
                  <View style={{ width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: tick ? (off ? c.label3 : c.key) : 'transparent', borderWidth: tick ? 0 : 1.5, borderColor: c.label3 }}>{tick && <Icon name="check" size={14} color={off ? c.card : c.onkey} bold={3} />}</View>
                  <View style={{ flex: 1 }}><T kind="strong">{`Season ${n}`}</T><T kind={pad ? 'tiny' : 'small'} tone="label2">{many(episodes, 'episode')}</T></View>
                  {here ? <Tag tone="ready">Already here</Tag> : off ? <Tag>Asked for</Tag> : null}
                </View>
              </Press>
            ))}
          </Group>
        </>
      )}
      {a.quality && <View style={{ marginBottom: 18 }}><Label>Quality</Label><Pick label="Quality" wide value={a.quality.value} onChange={a.quality.choose} items={a.quality.all.map((x) => [x.id, x.name])} /><T kind="small" tone="label2" style={{ marginTop: 7 }}>{cap(a.quality.all.find((x) => x.id === a.quality!.value)?.text ?? '')}</T></View>}
      {a.folder && <View style={{ marginBottom: 18 }}><Label>Folder</Label><Pick label="Folder" wide value={a.folder.value} onChange={a.folder.choose} items={a.folder.all.map((f): [string, string] => [f.id, f.name])} />{a.folder.value !== '' && <T kind="small" tone="label2" style={{ marginTop: 7 }}>{a.folder.all.find((f) => f.id === a.folder!.value)?.path}</T>}</View>}
    </Sheet>
  );
}

/** What stands over a choice. The choice says it itself to a screen reader. */
export const Label = ({ children }: { children: string }) => <T kind="strong" accessible={false} importantForAccessibility="no" style={{ marginBottom: 7 }}>{children}</T>;

function Facts({ t }: { t: TitleAsk }) {
  const v = useTitleView(t.titleId).data, n = t.seasons.filter((s) => s.number > 0).length, words = [t.year && String(t.year), n > 0 ? many(n, 'season') : v?.minutes && length(v.minutes), v?.genres.join(', ')].filter((x): x is string => !!x);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14 }}>
      {words.map((w) => <T key={w} kind="small" tone="label2">{w}</T>)}
      {v?.rating != null && <View accessible accessibilityLabel={`Rated ${v.rating.toFixed(1)} of 10`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Icon name="star" size={14} tone="label2" grows /><T kind="small" num tone="label2">{v.rating.toFixed(1)}</T></View>}
    </View>
  );
}

// ---------- All about it, after prototype/title/page.js ----------

/** The whole text, the facts, and what the signs mean. It is only read, so a cross closes it. */
export function About({ id }: Of) {
  const q = useTitleView(id), t = q.data, side = usePad() ? 0 : 4;
  if (!t) return <Sheet title="All about it" cancel="Close" cross><Load of={q}>{() => null}</Load></Sheet>;
  return (
    <Sheet title={t.name} cancel="Close" cross>
      <View style={{ marginHorizontal: side, marginBottom: 30 }}>
        {t.genres.length > 0 && <T kind="small" tone="label2" center style={{ marginTop: -14 }}>{t.genres.join(', ')}</T>}
        <T style={{ marginTop: 18, marginBottom: 2, fontSize: 17, lineHeight: 24 }}>{t.overview || 'Nobody has written about it yet.'}</T>
        <Known of={t} />
      </View>
      <H2>Information</H2>
      <View style={{ marginBottom: 34 }}><Table of={t} /></View>
      <Means of={t} />
      <Credits of={t} />
    </Sheet>
  );
}

// ---------- Something is wrong, and another copy, after web/src/slices/requests/TitleWrong.tsx ----------

export function What({ id, season }: Of) {
  const router = useRouter(), admin = runs(usePerson()), q = useWrong(id), w = q.data, [kind, setKind] = useState<WrongKind>('language'), other = admin && kind === 'other', help = useHelp(id), helps = kind === 'subtitles' ? help : null, send = useMutation({ mutationFn: () => api('POST', '/wrong', { titleId: id, kind }), onSuccess: () => { void again(); router.back(); toast('Sent. You hear when there is another copy', undefined, 'mail'); } });
  if (!w) return <Sheet title="What is wrong?"><Load of={q}>{() => null}</Load></Sheet>;
  const go = () => {
    if (helps) router.replace({ pathname: '/sheet/subtitles', params: { id, on: helps.on, lang: helps.lang } });
    else if (other) { router.back(); router.push({ pathname: '/checks', params: { title: id } }); }
    else if (admin) router.replace({ pathname: '/sheet/ask', params: { id, what: 'better', kind, ...(season == null ? {} : { season: String(season) }) } });
    else send.mutate();
  };
  return (
    <Sheet title="What is wrong?" ok={helps ? 'Go on' : other ? 'Say what it is' : admin ? 'Find another' : 'Send'} busy={send.isPending} onOk={go}>
      <T kind="small" tone="label2" style={{ marginBottom: 16 }}>{helps ? `movo helps you with that right now. The ${id.startsWith('m-') ? 'film' : 'series'} stays as it is.` : other ? 'Then movo files it under the right title.' : admin ? 'movo then looks for a copy without this problem.' : `${w.boss} gets a message and can find another copy.`}</T>
      {problem(send.error) && <Note tone="fail" title={problem(send.error)!} />}
      <Group>{(Object.keys(WRONG) as WrongKind[]).map((k) => <Row key={k} chosen={k === kind} chevron={false} title={WRONG[k][0]} sub={WRONG[k][1]} onPress={() => setKind(k)} />)}</Group>
    </Sheet>
  );
}

/** season is the one the page shows. Without it, somebody chooses here. */
export function Better({ id, season: at, kind = null }: Of) {
  const router = useRouter(), here = useTitleAsk(id, true).data?.seasons.filter((s) => s.here > 0).map((s) => s.number) ?? [], [picked, setPicked] = useState<number>(), known = at != null && here.includes(at), season = known ? at : picked ?? here.at(-1) ?? null, copies = useBetter(id, season, kind);
  const swap = useMutation({ mutationFn: ({ o, old }: { o: OfferView; old: OldFile | null }) => api<AskAnswer>('POST', `/requests/title/${encodeURIComponent(id)}/better`, { offerId: o.id, season, kind, old } satisfies SwapCopy), onSuccess: (_, { o }) => {
    void queries.invalidateQueries({ queryKey: ['titles'] }); void again(); router.back(); toast(`Getting the ${res(o.facts.resolution) || 'other'} one, ${gb(o.size)}`, undefined, 'download');
  } });
  const get = async (o: OfferView, old: OldFile | null) => { if (!old || await sure(replaceOld(old))) swap.mutate({ o, old }); };
  return (
    <Sheet title="Find another copy" cancel="Close">
      {here.length > 1 && !known && <View style={{ marginBottom: 18 }}><Label>Season</Label><Pick label="Season" wide value={String(season)} onChange={(s) => setPicked(Number(s))} items={here.map((n) => [String(n), n ? `Season ${n}` : 'Specials'])} /></View>}
      {problem(swap.error) && <Note tone="fail" title={problem(swap.error)!} />}
      <Load of={copies}>
        {(b) => (
          <>
            <T kind="small" tone="label2" style={{ marginBottom: 20 }}>{season ? `For season ${season}. ` : ''}You have {[res(b.haveResolution), gb(b.haveSize)].filter(Boolean).join(', ')}{b.haveLanguages.length > 0 && `, with ${list(b.haveLanguages)} sound`}. {b.old ? "You had it before movo. Once the new one is in its place, movo deletes it, and this can't be undone." : !b.stays ? 'It stays until the new one is complete.' : season == null ? 'It was there before movo, so it stays where it is, beside the new one.' : 'Files that were there before movo stay where they are, beside the new ones.'}</T>
            {b.offers.length > 0 ? (
              <Group head={b.language ? `With ${b.language} sound` : 'What the indexers have'}>
                {b.offers.map((o) => { const m = minutes(o.size, b.speed); return <Row key={o.id} title={tag(o)} sub={[gb(o.size), sound(o.facts), m && `ready in ${mins(m)}`].filter(Boolean).join(', ')} trail={<Button busy={swap.isPending && swap.variables.o.id === o.id} disabled={swap.isPending} label={`Get ${tag(o)}, ${gb(o.size)}`} onPress={() => void get(o, b.old)}>Get this</Button>} />; })}
              </Group>
            ) : b.looking ? <Waiting /> : <Note tone="run" title="Nothing better right now">{b.language ? `No copy with ${b.language} sound is out there. movo looks again every few hours.` : 'You have the best copy movo can find.'}</Note>}
          </>
        )}
      </Load>
    </Sheet>
  );
}
