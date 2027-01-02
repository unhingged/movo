/* What the page says about a title further down, and the sheet behind "more" says too: the text, the facts with each value under its name, and what the small signs mean. After prototype/title/page.js. */
import { View } from 'react-native';
import { useScores } from '@/api/titles';
import type { TitleView } from '@/api/types';
import { Press } from '@/kit';
import { CORNER, LIFT, T, useColours, useDark, useLarge, usePad } from '@/look';
import { Cut } from './Cut';
import { factsOf, meansOf } from './extras';
import { H2, Section } from './heads';
import { LARGE, SmallSigns } from './SmallSigns';
import { MORE_SCORES } from './tells';
import { useWindow } from './todo';

/** The text once more, for whoever comes from the episodes. A press opens all of it. */
export function AboutCard({ of: t }: { of: TitleView }) {
  const c = useColours(), dark = useDark(), window = useWindow(t.id);
  if (!t.overview) return null;
  return (
    <Section>
      <H2>About</H2>
      <Press label={`About ${t.name}, all of it. ${t.overview}`} hint="Opens all of it, with the facts" round={CORNER.card(22)} sink={0.985} onPress={() => window('about')}>{({ pressed }) => (
        <View style={{ paddingTop: 17, paddingHorizontal: 18, paddingBottom: 18, borderRadius: CORNER.card(22), backgroundColor: c.card, boxShadow: LIFT.card[dark ? 'dark' : 'light'], overflow: 'hidden' }}>
          {pressed && <View style={{ position: 'absolute', inset: 0, backgroundColor: c.fill }} />}
          <T style={{ lineHeight: 22, fontWeight: '600' }}>{t.name}</T>
          {t.genres.length > 0 && <T kind="small" tone="label2" style={{ fontSize: 14, lineHeight: 18 }}>{t.genres.join(', ')}</T>}
          <View style={{ marginTop: 12 }}><Cut text={t.overview!} lines={4} grown={6} style={{ fontSize: 15, lineHeight: 21 }} /></View>
        </View>
      )}</Press>
    </Section>
  );
}

const INFO = { fontSize: 15, lineHeight: 20 } as const;
/** Each value under its name, two beside each other as long as they are short. */
export function Table({ of: t }: { of: TitleView }) {
  const side = usePad() ? 0 : 4, large = useLarge(), scores = useScores().data, rows = factsOf(t, scores && !scores.omdb.on ? MORE_SCORES : undefined), all = large ? rows.flat().map((x) => [x]) : rows;
  if (!all.length) return <T kind="small" tone="label2" style={{ marginHorizontal: side }}>Nothing more is known yet. The movie database fills up when the day comes closer.</T>;
  return (
    <View style={{ gap: 16, marginHorizontal: side }}>{all.map((row) => (
      <View key={row[0]![0]} style={{ flexDirection: 'row', gap: 16 }}>{row.map(([k, v]) => <View key={k} accessible accessibilityLabel={`${k}: ${v}`} style={{ flex: 1, minWidth: 0 }}><T kind="small" style={{ ...INFO, fontWeight: '600' }}>{k}</T><T kind="small" tone="label2" style={{ ...INFO, marginTop: 1 }}>{v}</T></View>)}</View>
    ))}</View>
  );
}

/** One line for each small sign that is on this page. */
export function Means({ of: t, two = false }: { of: TitleView; /** Two beside each other, each under its sign: the page on a tablet */ two?: boolean }) {
  const c = useColours(), side = usePad() ? 0 : 4, large = useLarge(), all = meansOf(t), under = large || two;
  if (!all.length) return null;
  return (
    <Section>
      <H2>What the signs mean</H2>
      <View style={two ? { flexDirection: 'row', flexWrap: 'wrap', rowGap: 16, marginRight: -28 } : { gap: 14, marginHorizontal: side }}>{all.map(({ sign, text }) => (
        <View key={sign.text} accessible accessibilityLabel={`${sign.aloud}. ${text}`} style={{ flexDirection: under ? 'column' : 'row', gap: under ? 5 : 12, ...(two ? { width: large ? '100%' : '50%', paddingRight: 28 } : {}) }}>
          <View style={{ width: under ? undefined : 96, minHeight: 20, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' }}><SmallSigns of={[sign]} ink={c.label} cut={c.ground} size={LARGE} /></View>
          <T kind="small" tone="label2" style={[INFO, under ? null : { flex: 1 }]}>{text}</T>
        </View>
      ))}</View>
    </Section>
  );
}
