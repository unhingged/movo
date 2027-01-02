import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSubs, type Spot } from '@/api/subs';
import type { SubtitleLine, TitleKind } from '@/api/types';
import { toneOf, Wide } from '@/kit';
import { CORNER, Icon, mix, T, useColours, type Tone } from '@/look';
import { softOf, useLit } from '../lit';
import { out } from '../top';
import { moment } from './words';

/** A language as its two letters. */
export function Badge({ code, tone }: { code: string; tone?: Tone }) {
  const c = useColours(), lit = tone && tone !== 'off', ink = lit ? toneOf(c, tone) : c.label;
  return <View accessible={false} style={{ minWidth: 36, height: 32, paddingHorizontal: 6, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: lit ? mix(ink, c.card, 0.12) : c.fill }}><T kind="tinyStrong" maxFontSizeMultiplier={1.3} style={{ color: ink }}>{code.toUpperCase()}</T></View>;
}

/** The words on a picture, the way they look on the TV. An episode has a picture of its own. A film gives the colours of its poster, because movo doesn't have this very scene. */
export function Still({ id, at, kind, line }: { id: string; at?: Spot | null; kind: TitleKind; line: SubtitleLine }) {
  useLit(id, true, true);
  const soft = softOf(id);
  return (
    <View accessible accessibilityLabel={line.text ? `Subtitle: ${line.text}` : 'A picture of it'} style={{ width: '100%', aspectRatio: 16 / 8.2, borderRadius: CORNER.wide(16), overflow: 'hidden', backgroundColor: '#14161b', justifyContent: 'flex-end' }}>
      {!!soft && <Image source={soft} contentFit="cover" contentPosition={{ left: '50%', top: '34%' }} style={StyleSheet.absoluteFill} />}
      {at && <Wide id={id} season={at.season} episode={at.episode} style={[StyleSheet.absoluteFill, { backgroundColor: 'transparent' }]} />}
      <LinearGradient colors={['rgba(6,7,10,.86)', 'rgba(6,7,10,.6)', 'rgba(6,7,10,.06)']} locations={[0, 0.36, 0.78]} start={{ x: 0, y: 1 }} end={{ x: 0, y: 0 }} style={StyleSheet.absoluteFill} />
      {line.at > 0 && <View style={{ position: 'absolute', left: 12, top: 12, borderRadius: 99, paddingHorizontal: 9, paddingVertical: 2, backgroundColor: 'rgba(6,7,10,.62)' }}><T kind="tinyStrong" num style={{ color: '#fff' }}>{moment(line.at, kind)}</T></View>}
      <T kind="strong" center style={{ color: '#fff', fontSize: 18, lineHeight: 23, alignSelf: 'center', maxWidth: '86%', marginBottom: 16, textShadowColor: 'rgba(0,0,0,.9)', textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } }}>{line.text}</T>
    </View>
  );
}

export interface Tick { text: string; say?: string; state: 'ok' | 'bad' | 'run' | '' }
export function Ticked({ of }: { of: Tick[] }) {
  const c = useColours();
  return (
    <View accessibilityLiveRegion="polite" style={{ gap: 16, marginVertical: 6 }}>
      {of.map((s) => (
        <View key={s.text} accessible accessibilityLabel={[s.text, s.say, s.state === 'ok' ? 'done' : s.state === 'bad' ? 'failed' : s.state === 'run' ? 'now' : 'later'].filter(Boolean).join(', ')} style={{ flexDirection: 'row', alignItems: 'center', gap: 13, opacity: s.state ? 1 : 0.5 }}>
          <View collapsable={false} style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: s.state === 'run' ? 'transparent' : c.fill }}>{s.state === 'run' ? <ActivityIndicator color={c.label2} /> : s.state === 'ok' ? <Icon name="check" size={15} tone="ready" bold={2.8} /> : s.state === 'bad' ? <Icon name="close" size={15} tone="fail" bold={2.8} /> : null}</View>
          <View style={{ flex: 1 }}><T style={{ fontWeight: '500' }}>{s.text}</T>{s.say && <T kind="small" tone="label2">{s.say}</T>}</View>
        </View>
      ))}
    </View>
  );
}

export const End = ({ children }: { children: ReactNode }) => <T kind="small" tone="label2" style={{ marginHorizontal: 4, marginTop: 4, marginBottom: 18 }}>{children}</T>;
/** OpenSubtitles asks every app to say this wherever subtitles are searched or picked. */
export function Credit() {
  const c = useSubs().data?.credit;
  return c ? <T kind="tiny" tone="label2" style={{ marginHorizontal: 4, marginBottom: 14 }}>{c.text} <T kind="tiny" tone="label2" accessibilityRole="link" onPress={() => out(c.url)} style={{ textDecorationLine: 'underline' }}>{c.name}</T></T> : null;
}
