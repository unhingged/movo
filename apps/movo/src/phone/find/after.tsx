/* Everything under the top of a title's page on a phone, after prototype/title/page.js: what has to be known, episodes, trailers and extras, who made it, more like it, the copy, what it is about, information, and what the signs mean. */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { runs, usePerson } from '@/api/client';
import { usePlayTitle } from '@/api/play';
import { useWrong } from '@/api/requests';
import { useLike, useTitleView } from '@/api/titles';
import type { TitleView } from '@/api/types';
import { Flow, Group, Press, Row, Sheet, toneOf } from '@/kit';
import { DROID } from '@/kit/Droid';
import { CORNER, Icon, LIFT, T, useColours, useDark, useLarge } from '@/look';
import { held } from './answer';
import { Care, Credits, Told, Wrong } from './below';
import { Titles } from './cards';
import { Clips } from './Clips';
import { Old } from './data';
import { AboutCard, Means, Table } from './Details';
import { Folk } from './folk';
import { H2, Section } from './heads';
import { opening } from './opening';
import { Seasons } from './seasons';
import { Strip } from './strip';
import { useCopy, useSubsSay, useWindow } from './todo';

/** typed: a season that an address asked for. */
export function After({ of: t, typed }: { of: TitleView; typed?: number }) {
  const router = useRouter(), like = useLike(t.id).data, p = usePlayTitle(t.id, held(t)).data, [picked, setPicked] = useState<number | null>(null);
  return (
    <View style={{ paddingTop: 6 }}>
      <Old since={t.oldSince} />
      <Told of={t} />
      {t.kind === 'series' && t.seasons.length > 0 && <Strip of={t} season={picked ?? opening(t, p, typed)} onSeason={setPicked} />}
      <Clips of={t} />
      <Folk of={t} />
      {!!like?.length && <Flow comes style={{ marginBottom: 8 }}><H2 aloud="More like this, all of them" onPress={t.alike ? () => router.push({ pathname: '/like/[id]', params: { id: t.id, name: t.name } }) : undefined}>More like this</H2><Titles of={like} /></Flow>}
      <Dossier of={t} />
      <AboutCard of={t} />
      <Section><H2>Information</H2><Table of={t} /></Section>
      <Means of={t} />
      <Credits of={t} />
    </View>
  );
}

/** The copy as one card, and what is wrong with it for whoever doesn't run movo. */
function Dossier({ of: t }: { of: TitleView }) {
  const c = useColours(), dark = useDark(), x = useCopy(t), me = usePerson(), w = useWrong(t.id).data, window = useWindow(t.id), one = x?.kind === 'have' && !runs(me) && w?.here ? w : null;
  if (!x) return null;
  return (
    <Section>
      <H2>{x.head}</H2>
      <Press label={`${x.head}. ${x.bits.join(', ')}. ${x.sub}`} hint="Shows all about it" round={CORNER.card(22)} sink={0.985} onPress={() => window('copy')}>{({ pressed }) => (
        <View style={{ minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 15, paddingLeft: 18, paddingRight: 14, borderRadius: CORNER.card(22), backgroundColor: c.card, boxShadow: LIFT.card[dark ? 'dark' : 'light'], overflow: 'hidden' }}>
          {pressed && <View style={{ position: 'absolute', inset: 0, backgroundColor: c.fill }} />}
          <View style={{ flex: 1, minWidth: 0 }}>
            <T num style={{ lineHeight: 23, fontWeight: '600' }}>{x.bits.map((b, i) => <T key={b} num style={{ lineHeight: 23, fontWeight: '600' }}>{i > 0 && <T tone="label3">{'  ·  '}</T>}{b.replace(/(\d) (GB|MB|TB)/, '$1\u00a0$2')}</T>)}</T>
            <T kind="small" style={{ marginTop: 2, color: x.tone ? toneOf(c, x.tone) : c.label2 }}>{x.sub}</T>
          </View>
          <Icon name="next" size={17} tone="label3" bold={2.6} />
        </View>
      )}</Press>
      {one && (one.mine ? <T kind="small" tone="label2" style={{ marginTop: 16, marginHorizontal: 4 }}>{`You said something is wrong with it. ${one.boss} knows.`}</T>
        : <Press role="button" label="Something is wrong with it" round={8} onPress={() => window('wrong')} style={{ alignSelf: 'flex-start', marginTop: 4, marginHorizontal: 4 }}><View style={{ minHeight: DROID ? 48 : 44, justifyContent: 'center' }}><T kind="small" tone="label2" style={{ textDecorationLine: 'underline', textDecorationColor: c.label3 }}>Something is wrong with it</T></View></Press>)}
    </Section>
  );
}

// ---------- What opens over the page ----------

/** All about the copy: picture, sound, size, subtitles, and what whoever runs movo can do with it. */
export function CopySheet({ id }: { id: string }) {
  const t = useTitleView(id).data;
  return t ? <Copy of={t} /> : <Sheet title="Your copy" cancel="Done">{null}</Sheet>;
}
function Copy({ of: t }: { of: TitleView }) {
  const router = useRouter(), large = useLarge(), x = useCopy(t), subs = useSubsSay(t.id), admin = runs(usePerson()), one = subs && subs.to.on !== 'all';
  if (!x) return <Sheet title="Your copy" cancel="Done"><T tone="label2" style={{ marginHorizontal: 4 }}>It isn't here any more.</T></Sheet>;
  const spec = (k: string, v: string, about = '') => <View key={k} accessible accessibilityLabel={[`${k}: ${v}`, about].filter(Boolean).join('. ')} style={{ minHeight: 60, flexDirection: large ? 'column' : 'row', alignItems: large ? 'flex-start' : 'center', gap: large ? 2 : 12, paddingHorizontal: 14, paddingVertical: 10 }}><View style={large ? undefined : { flex: 1, minWidth: 0 }}><T kind="tiny" tone="label2">{k}</T><T style={{ fontWeight: '600' }}>{v}</T></View>{about !== '' && <T kind="small" tone="label2" style={large ? undefined : { maxWidth: '48%', textAlign: 'right' }}>{about}</T>}</View>;
  return (
    <Sheet title={x.head} cancel="Done">
      <Group>{x.rows.map(([k, v, about]) => spec(k, v, about))}</Group>
      {x.kind === 'have' ? <Group>{one && <Row icon={subs.tone === 'need' ? 'warn' : 'captions'} title={subs.head} sub={subs.sub} onPress={subs.open} />}<Row icon="captions" title={subs && !one ? subs.head : 'All subtitles'} sub="See them all, or get another language" onPress={() => router.push({ pathname: '/sheet/subtitles', params: { id: t.id, on: 'all' } })} /></Group>
        : x.gets !== '' && <Group>{spec('Subtitles', x.gets)}</Group>}
      {admin ? !!t.files?.length && <Care of={t} season={0} /> : x.kind === 'have' && <Wrong id={t.id} />}
    </Sheet>
  );
}

/** The list of every episode, with all that can be done with one. */
export function EpisodesSheet({ id, season }: { id: string; season?: number | null }) {
  const t = useTitleView(id).data, p = usePlayTitle(id, !!t && held(t)).data, [picked, setPicked] = useState(season ?? null);
  return <Sheet title="All episodes" cancel="Done">{t ? <Seasons of={t} season={picked ?? opening(t, p)} onSeason={setPicked} alone /> : null}</Sheet>;
}
