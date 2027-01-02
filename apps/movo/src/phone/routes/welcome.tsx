import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, useWindowDimensions, View } from 'react-native';
import { usePerson } from '@/api/client';
import { useAtHome } from '@/api/library';
import { useMyNews } from '@/api/mine';
import type { LibraryTitle } from '@/api/types';
import { Button, Poster } from '@/kit';
import { many, T, useCalm, useColours, veil } from '@/look';
import { Beside, useBesideCovers } from '@/phone/door/Covers';
import { Door, Low, Title } from '@/phone/door/parts';

/** Once, after somebody made their account: what is here already, and whom to ask for more. */
export default function Welcome() {
  const me = usePerson(), router = useRouter(), movies = useAtHome('movie', 16), series = useAtHome('series', 8), boss = useMyNews().data?.owner;
  const m = movies.data?.total, s = series.data?.total, known = m !== undefined && s !== undefined, covers = mix(movies.data?.titles ?? [], series.data?.titles ?? []).filter((t) => t.title.hasPoster);
  const here = known && [m && many(m, 'movie'), s && `${s} series`].filter(Boolean).join(' and '), ask = me.role === 'viewer' ? '' : ` Something missing? Ask ${boss || 'for it'}${boss ? ' for it' : ''}.`;
  const text = !known ? '' : here ? `${here} ${m + s > 1 ? 'are' : 'is'} here already.${ask}` : me.role === 'viewer' ? 'The library is still empty. What the household adds shows up here.' : 'The library is still empty. You can be the first to ask for something.';
  const films = useMemo(() => covers.map(({ title }) => title.id), [movies.data, series.data]);
  return <Beside films={films}><Hello {...{ title: `Hello, ${me.name}`, text, covers }} onGo={() => (router.canGoBack() ? router.back() : router.replace('/'))} /></Beside>;
}

function Hello({ title, text, covers, onGo }: { title: string; text: string; covers: LibraryTitle[]; onGo: () => void }) {
  const go = <Button main big wide onPress={onGo}>Look around</Button>;
  if (useBesideCovers()) return <Door title={title} text={text} foot={go} />;
  return (
    <Low under={236} wide={480} covers={(high) => <Covers of={covers} high={high} />}>
      <Title>{title}</Title>
      <T tone="label2" accessibilityLiveRegion="polite" style={{ marginTop: 8, marginBottom: 12, minHeight: 44 }}>{text}</T>
      {go}
    </Low>
  );
}

/** A series after every two films, so the wall shows both. */
const mix = (movies: LibraryTitle[], series: LibraryTitle[]) => movies.flatMap((x, i) => (i % 2 && series[(i - 1) / 2] ? [x, series[(i - 1) / 2]!] : [x])).concat(movies.length ? [] : series);

/** How far each of four columns is pushed up. */
const UP = [0, -46, 0, -26];
/** Covers of what is at home, a little wider than the screen. They come up one after the other, and only fade with less movement. */
function Covers({ of, high }: { of: LibraryTitle[]; high: number }) {
  const c = useColours(), { width } = useWindowDimensions(), n = Math.max(4, Math.round(width / 130)), one = (width + 52 - 10 * (n - 1)) / n, rows = Math.ceil(high / (one * 1.5 + 10)) + 1;
  if (!of.length) return null;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', top: 0, left: -26, right: -26, height: high, overflow: 'hidden', flexDirection: 'row', gap: 10 }}>
      {Array.from({ length: n }, (_, x) => <View key={x} style={{ width: one, gap: 10, marginTop: UP[x % 4] }}>{Array.from({ length: rows }, (_, y) => { const t = of[(y * n + x) % of.length]!; return <Rise key={y} after={(x + y) * 55}><Poster id={t.title.id} title={t.title.name} quiet /></Rise>; })}</View>)}
      <LinearGradient colors={[c.ground, c.ground, veil(c.ground, 0.7), veil(c.ground, 0), veil(c.ground, 0), c.ground]} locations={[0, 34 / high, 60 / high, 0.24, 0.62, 1]} style={{ position: 'absolute', inset: 0 }} />
    </View>
  );
}
function Rise({ after, children }: { after: number; children: React.ReactNode }) {
  const at = useRef(new Animated.Value(0)).current, calm = useCalm();
  useEffect(() => { Animated.timing(at, { toValue: 1, duration: 520, delay: after, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); }, []);
  return <Animated.View style={{ opacity: at, transform: calm ? [] : [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [34, 0] }) }] }}>{children}</Animated.View>;
}
