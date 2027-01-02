import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { problem } from '@/api/client';
import { secs, useIndexers } from '@/api/indexers';
import { tryOut, useQuality } from '@/api/server';
import { useTyped } from '@/api/titles';
import type { OfferView, TitleKind } from '@/api/types';
import { Button, Empty, Field, Group, Note, Pick, Poster, Row, Sheet, Tag } from '@/kit';
import { CORNER, gb, Icon, LIFT, list, many, MONO, SIZE, T, useColours, useDark } from '@/look';

/** id: as the catalogue has it, or one of the films Internet Archive is known for. */
interface Film { id: string; kind: TitleKind; name: string; year: number | null; hasPoster?: boolean }
const FREE: Film[] = [{ id: 'free-1', kind: 'movie', name: 'Night of the Living Dead', year: 1968 }, { id: 'free-2', kind: 'movie', name: 'Nosferatu', year: 1922 }, { id: 'free-3', kind: 'movie', name: 'His Girl Friday', year: 1940 }];
const IDEAS: Film[] = [{ id: 'm-329865', kind: 'movie', name: 'Arrival', year: 2016 }, { id: 'm-438631', kind: 'movie', name: 'Dune', year: 2021 }, { id: 'm-666277', kind: 'movie', name: 'Past Lives', year: 2023 }, { id: 's-95480', kind: 'series', name: 'Slow Horses', year: 2022 }];
const isFree = (t: Film) => t.id.startsWith('free-'), fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const FROM: Record<string, string> = { BluRay: 'from a disc', 'WEB-DL': 'from a streaming service', WEBRip: 'recorded from a stream', Remux: 'the disc itself', HDTV: 'recorded from TV', DVD: 'from a DVD', CAM: 'filmed in a cinema', Screener: 'a preview copy' };
/** One release in a few words. */
const facts = (o: OfferView) => [o.facts.resolution === 2160 ? '4K' : o.facts.resolution ? `${o.facts.resolution}p` : 'Sharpness unknown', o.facts.source && (FROM[o.facts.source] ?? o.facts.source), gb(o.size), o.seeds != null ? `${o.seeds} sharing` : o.protocol === 'usenet' && o.publishedAt ? `${many(Math.max(0, Math.floor((Date.now() - Date.parse(o.publishedAt)) / 86_400_000)), 'day')} old` : null, o.indexerName].filter(Boolean).join(', ');

/** A search that downloads nothing, and says for each release why movo would take it or not. After web/src/slices/indexers/TrySheet.tsx. id: only this indexer is asked. */
export function TrySheet({ id }: { id?: string }) {
  const router = useRouter(), c = useColours(), dark = useDark(), all = useIndexers().data ?? [], quality = useQuality().data, only = id ? all.find((x) => x.id === id) : undefined;
  const [title, setTitle] = useState<Film | null>(null), [text, setText] = useState(''), [season, setSeason] = useState('1');
  // One that is down is asked too: this is a good moment to find out
  const can = (only ? [only] : all).filter((x) => x.on && !x.site.notReady && x.site.how !== 'feed' && (!x.trouble || x.trouble.kind === 'down')), films = can.some((x) => x.site.id === 'archive'), archive = can.length === 1 && films;
  const run = useMutation({ mutationFn: (of: { title: Film; season: string; quality: string | null }) => tryOut({ titleId: of.title.id, qualityId: of.quality, season: of.title.kind === 'series' ? Number(of.season) : null, indexerId: id ?? null, offers: null }) });
  // Another quality asks nobody again: the server judges the same releases once more
  const judge = useMutation({ mutationFn: (qualityId: string) => tryOut({ titleId: title!.id, qualityId, season: title!.kind === 'series' ? Number(season) : null, indexerId: id ?? null, offers: run.data!.offers }) });
  const chosen = judge.variables ?? run.data?.qualityId ?? '', find = (t: Film, s = '1') => { judge.reset(); setTitle(t); setText(t.name); setSeason(s); run.mutate({ title: t, season: s, quality: chosen || null }); };

  const q = fold(text), open = !!q && text !== title?.name, { words: settled, setWords, found, fresh } = useTyped(open ? text : ''), known = films ? FREE.filter((t) => fold(t.name).includes(q)) : [];
  const matches: Film[] = [...known, ...(settled ? found.data?.titles ?? [] : []).filter((t) => !known.some((k) => k.name === t.name && k.year === t.year))].slice(0, 5);
  const now = judge.data ?? run.data, offers = now?.offers ?? [], good = offers.filter((o) => o.fits), no = offers.filter((o) => !o.fits), [best, ...more] = good;
  const card = { backgroundColor: c.card, borderRadius: CORNER.card(SIZE.box), boxShadow: LIFT.card[dark ? 'dark' : 'light'] } as const;

  if (!can.length) return (
    <Sheet title={only ? `Try ${only.name}` : 'Try a search'} cancel="Done">
      <Empty look="strip" icon="indexers" title="No indexer to ask" action={!only?.site.notReady && <Button main onPress={() => router.replace({ pathname: '/sheet/connection', params: { what: 'add' } })}>Add an indexer</Button>}>{only?.site.notReady ?? (all.length ? 'All of them are off or not working.' : 'Add one first.')}</Empty>
    </Sheet>
  );
  return (
    <Sheet title={only ? `Try ${only.name}` : 'Try a search'} cancel="Done">
      <Field label="Movie or series" value={text} onChange={setText} hint="Type a title" go="search" onGo={() => { if (!open) return; if (known.length || fresh) { if (matches[0]) find(matches[0]); } else setWords(text.trim()); }} />
      {open ? (
        matches.length > 0 ? <Group>{matches.map((t) => <Row key={t.id} icon={isFree(t) ? 'film' : undefined} img={isFree(t) ? undefined : <Poster id={t.id} title={t.name} size="s" quiet none={!t.hasPoster} />} title={t.name} sub={[t.year, t.kind === 'series' ? 'series' : 'movie'].filter(Boolean).join(', ')} onPress={() => find(t)} />)}</Group>
          : found.error ? <Note tone="need" title="The search didn't work">{problem(found.error)}</Note>
          : settled && !found.isFetching ? <T tone="label2" style={{ marginHorizontal: 4, marginBottom: 18 }}>{`Nothing by that name. Try ${only?.site.id === 'archive' ? 'Nosferatu' : 'Arrival or Slow Horses'}.`}</T> : null
      ) : !title ? (
        <>
          <View accessibilityLabel="Suggestions" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>{(only?.site.id === 'archive' ? FREE : IDEAS).map((t) => <Button key={t.id} onPress={() => find(t)}>{t.name}</Button>)}</View>
          <T tone="label2" style={{ marginHorizontal: 4, marginBottom: 10 }}>Nothing is downloaded. movo only shows what it would do.</T>
        </>
      ) : run.isPending ? <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 26 }}><ActivityIndicator color={c.label2} /><T tone="label2" style={{ flex: 1 }}>{`Asking ${list(can.map((x) => x.name))}`}</T></View>
        : run.error || !now ? <Note tone="fail" title="The search didn't work" actions={<Button onPress={() => find(title, season)}>Try again</Button>}>{problem(run.error)}</Note> : (
          <>
            <T kind="small" style={{ fontWeight: '600', marginHorizontal: 4, marginBottom: 6 }}>Choose for</T>
            <Pick wide label="Choose for" value={chosen} onChange={(to) => judge.mutate(to)} items={(quality?.all ?? []).map((x): [string, string] => [x.id, `${x.name}: ${x.movieText}`])} />
            {now.seasons.length > 0 && <View style={{ marginTop: 14 }}><Pick wide label="Season" value={season} onChange={(s) => find(title, s)} items={now.seasons.map((n): [string, string] => [String(n), `Season ${n}`])} /></View>}
            {judge.error && <View style={{ marginTop: 14 }}><Note tone="fail" title={problem(judge.error)!} /></View>}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 8, marginTop: 18, marginBottom: 18 }}>
              {run.data!.asked.map((x) => <View key={x.id} accessible style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 }}><Tag tone={x.problem ? 'need' : x.results ? 'ready' : 'off'} icon={x.problem ? 'warn' : x.results ? 'check' : 'minus'}>{`${x.name}: ${x.problem ? 'no answer' : many(x.results, 'result')}`}</Tag><T kind="tiny" tone="label2" num style={{ flexShrink: 1 }}>{x.problem ?? secs(x.milliseconds)}</T></View>)}
            </View>
            {run.data!.notAsked.length > 0 && <T tone="label2" style={{ marginBottom: 18 }}>{`Not asked: ${list(run.data!.notAsked.map((x) => `${x.name} (${x.why})`))}.`}</T>}
            {best ? (
              <View style={[card, { borderWidth: 2, borderColor: c.ready, paddingVertical: 14, paddingHorizontal: 16, marginBottom: 22, gap: 6 }]}>
                <View accessibilityRole="header" accessible style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="checkcircle" size={20} tone="ready" /><T kind="strong">movo would take this one</T></View>
                <Release of={best} />
                {best.why.map((y) => <View key={y} style={{ flexDirection: 'row', gap: 8 }}><View style={{ paddingTop: 3 }}><Icon name="check" size={15} tone="ready" bold={2.6} /></View><T style={{ flex: 1 }}>{y}</T></View>)}
              </View>
            ) : offers.length ? <Note tone="need" title={`${offers.length} found, none good enough`}>movo would look again every few hours. Another quality above changes what fits.</Note>
              : <Note tone="need" title={`Nothing for ${title.name}`}>{archive ? 'Internet Archive only has films that are free to share, such as Nosferatu.' : isFree(title) ? 'Only Internet Archive has it.' : 'Another indexer may have it.'}</Note>}
            {more.length > 0 && <Releases head="Good enough too, in this order" of={more} />}
            {no.length > 0 && <Releases head="Refused, and why" of={no} />}
          </>
        )}
    </Sheet>
  );
}

const Release = ({ of: o }: { of: OfferView }) => <View accessible><T kind="tiny" style={{ ...MONO }}>{o.name}</T><T kind="tiny" tone="label2" num style={{ marginTop: 2 }}>{facts(o)}</T></View>;
function Releases({ head, of }: { head: string; of: OfferView[] }) {
  const [most, setMost] = useState(20);
  return (
    <Group head={head}>
      {of.slice(0, most).map((o) => <View key={o.id} style={{ paddingHorizontal: 14, paddingVertical: 11 }}><Release of={o} />{o.whyNot.length > 0 && <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}><View style={{ paddingTop: 2 }}><Icon name="close" size={13} tone="need" bold={2.6} /></View><T kind="tiny" tone="need" style={{ flex: 1 }}>{o.whyNot.join('. ')}</T></View>}</View>)}
      {of.length > most && <Row title={`Show all ${of.length}`} onPress={() => setMost(of.length)} />}
    </Group>
  );
}
