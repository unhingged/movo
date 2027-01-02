/* Everything under the top of a title's page on a tablet, after prototype/title/pad.js: what has to be known, episodes, who made it, more like it, and at the end the copy beside the information. */
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { runs, usePerson } from '@/api/client';
import { usePlayTitle } from '@/api/play';
import { useWrong } from '@/api/requests';
import { useLike, useScores } from '@/api/titles';
import type { TitleView } from '@/api/types';
import { Flow, Press, toneOf } from '@/kit';
import { CORNER, Icon, LIFT, T, useBeside, useColours, useDark, useLarge } from '@/look';
import { held } from '@/phone/find/answer';
import { Credits, Told } from '@/phone/find/below';
import { Titles } from '@/phone/find/cards';
import { Old } from '@/phone/find/data';
import { useSpecs } from '@/phone/find/facts';
import { Clips } from '@/phone/find/Clips';
import { AboutCard, Means } from '@/phone/find/Details';
import { warned } from '@/phone/find/extras';
import { Folk } from '@/phone/find/folk';
import { H2, Section } from '@/phone/find/heads';
import { opening } from '@/phone/find/opening';
import { squareOf } from '@/phone/find/square';
import { infoOf, MORE_SCORES } from '@/phone/find/tells';
import { useSubsSay, useWindow } from '@/phone/find/todo';
import { Episodes } from './episodes';

/** typed: a season that an address asked for. */
export function PadBelow({ of: t, typed }: { of: TitleView; typed?: number }) {
  const router = useRouter(), like = useLike(t.id).data, p = usePlayTitle(t.id, held(t)).data, [picked, setPicked] = useState<number | null>(null);
  return (
    <View style={{ paddingTop: 8 }}>
      <Old since={t.oldSince} />
      <Told of={t} />
      {t.kind === 'series' && t.seasons.length > 0 && <Episodes of={t} season={picked ?? opening(t, p, typed)} onSeason={setPicked} />}
      <Clips of={t} />
      <Folk of={t} />
      {!!like?.length && <Flow comes><H2 aloud="More like this, all of them" onPress={t.alike ? () => router.push({ pathname: '/like/[id]', params: { id: t.id, name: t.name } }) : undefined}>More like this</H2><Titles of={like} /></Flow>}
      <End of={t} />
      <Credits of={t} />
    </View>
  );
}

/** The copy and the text at the left, and beside them the information and what the signs mean. On a tablet that stands one is under the other, and with nothing at the left the rest has all of the width. */
function End({ of: t }: { of: TitleView }) {
  const specs = useSpecs(t), beside = useBeside(), left = !!specs || !!t.overview, both = left && beside;
  return (
    <Flow style={both ? { flexDirection: 'row', gap: 44 } : undefined}>
      {left && <View style={both ? { width: 340 } : { maxWidth: 460 }}>{specs && <Section><H2>{specs.head}</H2><Copy of={t} specs={specs} /><Wrong of={t} /></Section>}<AboutCard of={t} /></View>}
      <View style={both ? { flex: 1, minWidth: 0 } : undefined}><Section><H2>Information</H2><Information of={t} /></Section><Means of={t} two /></View>
    </Flow>
  );
}

/** One card. In the square stands how sharp it is. */
function Copy({ of: t, specs }: { of: TitleView; specs: NonNullable<ReturnType<typeof useSpecs>> }) {
  const c = useColours(), dark = useDark(), subs = useSubsSay(t.id), x = squareOf(specs, subs?.head), window = useWindow(t.id), small = (text: string, need?: boolean): ReactNode => text !== '' && <T kind="small" num tone="label2" style={{ marginTop: 2, lineHeight: 20, ...(need ? { color: toneOf(c, 'need') } : {}) }}>{text}</T>;
  const card = (held: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 14, paddingLeft: 14, paddingRight: 16, borderRadius: CORNER.card(20), backgroundColor: c.card, boxShadow: LIFT.card[dark ? 'dark' : 'light'], overflow: 'hidden' }}>
      {held && <View style={{ position: 'absolute', inset: 0, backgroundColor: c.fill }} />}
      <View style={{ width: 76, height: 76, borderRadius: CORNER.card(15, -14), alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill2 }}><T kind="name" maxFontSizeMultiplier={1.2} style={{ fontSize: x.sharp.length > 3 ? 20 : 24, lineHeight: 30, letterSpacing: -0.9 }}>{x.sharp}</T></View>
      <View style={{ flex: 1, minWidth: 0 }}><T style={{ lineHeight: 22, fontWeight: '600' }}>{x.sound}</T>{small(x.about, x.here && subs?.tone === 'need')}{small(x.last)}</View>
      {x.here && <Icon name="next" size={16} tone="label3" bold={2.4} />}
    </View>
  );
  return x.here ? <Press label={x.aloud} hint="Shows all about it" round={CORNER.card(20)} sink={0.985} onPress={() => window('copy')} style={{ maxWidth: 460 }}>{({ pressed }) => card(pressed)}</Press> : <View accessible accessibilityLabel={x.aloud} style={{ maxWidth: 460 }}>{card(false)}</View>;
}

/** Quieter, right below the copy. Whoever said it already reads who knows of it. */
function Wrong({ of: t }: { of: TitleView }) {
  const admin = runs(usePerson()), w = useWrong(t.id).data, window = useWindow(t.id), said = !!w?.mine && !admin;
  if (!w?.here || w.busy) return null;
  const line = <View style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 6 }}><Icon name="warn" size={19} tone="label2" grows /><T tone="label2" style={{ flexShrink: 1, fontSize: 16, lineHeight: 21 }}>{said ? `You said something is wrong with it. ${w.boss} knows about it.` : 'Something is wrong with it'}</T></View>;
  return said ? <View accessible style={{ marginTop: 4 }}>{line}</View> : <Press label="Something is wrong with it" round={12} onPress={() => window('wrong')} style={{ alignSelf: 'flex-start', marginTop: 4 }}>{line}</Press>;
}

/** Plain words, three beside each other. What movo doesn't know isn't there. */
function Information({ of: t }: { of: TitleView }) {
  const large = useLarge(), admin = runs(usePerson()), omdb = useScores().data?.omdb, warns = warned(t), all = warns ? [...infoOf(t), warns] : infoOf(t), one = ([k, v]: [string, string], wide?: boolean) => <View key={k} accessible accessibilityLabel={`${k}: ${v}`} style={{ width: large ? '100%' : wide ? '66.6%' : '33.3%', paddingRight: 28 }}><T style={{ fontSize: 16, lineHeight: 21, fontWeight: '600' }}>{k}</T><T tone="label2" style={{ marginTop: 1, fontSize: 16, lineHeight: 21 }}>{v}</T></View>;
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 18, marginRight: -28 }}>{all.length ? all.map((x) => one(x)) : <T tone="label2" style={{ fontSize: 16, lineHeight: 21 }}>Nothing more is known yet. The movie database fills up when the day comes closer.</T>}{admin && omdb?.state === 'missing' && one([MORE_SCORES[0], `${MORE_SCORES[1]} Only people who run movo see this.`], true)}</View>;
}
