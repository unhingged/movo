import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { ApiProblem } from '@/api/client';
import { Button, Lifts, Note, Opens, Poster, Row, useBreath } from '@/kit';
import { FADES } from '@/kit/soft';
import { CORNER, Icon, LIFT, mix, SIZE, T, useColours, useDark, useLarge, veil } from '@/look';
import { prepare } from '@/phone/find/ahead';
import { page } from '@/phone/find/cards';
import { PLAIN } from '@/phone/look';
import { INK, type DiskCard, type PartKey, type TitleLine } from './stock';

/* The pieces of Storage on a phone and a tablet, as in prototype/demo/phone-storage.js. */

/** A disk: how much is free and for how long, one bar in parts, and the same parts in words. */
export function Disk({ of: d }: { of: DiskCard }) {
  const c = useColours(), dark = useDark(), large = useLarge(), ink = d.need ? 'need' : 'label', of = (key: PartKey) => mix(c.label, c.card, INK[key]);
  return (
    <View style={{ borderRadius: CORNER.card(24), backgroundColor: c.card, padding: 18, boxShadow: LIFT.card[dark ? 'dark' : 'light'] }}>
      <View accessible accessibilityLabel={d.label}>
        {d.head && (
          <View style={{ flexDirection: 'row', flexWrap: large ? 'wrap' : 'nowrap', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Icon name="disk" size={18} tone="label2" grows /><T kind="smallStrong" style={{ flex: large ? undefined : 1 }}>{d.head}</T>{d.kind && <T kind="small" tone="label2">{d.kind}</T>}
          </View>
        )}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 }}>
          {d.icon && <View style={{ alignSelf: 'center' }}><Icon name={d.icon} size={22} tone={ink} bold={2.2} grows /></View>}
          <T kind="name" num accessibilityRole="text" tone={ink} style={[PLAIN, d.off ? { fontSize: 20, lineHeight: 26, letterSpacing: -0.4 } : { fontSize: 26, lineHeight: 32, letterSpacing: -0.52 }]}>{d.free}</T>
          {d.of && <T kind="small" num tone="label2">{d.of}</T>}
        </View>
        {d.warns && <T kind="small" tone="need" style={{ marginTop: 4 }}>{d.warns}</T>}
        {d.says && <T kind="small" num tone="label2" style={{ marginTop: 4 }}>{d.says}</T>}
      </View>
      {d.bar.length > 0 && <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ flexDirection: 'row', gap: 2, height: 14, borderRadius: 7, overflow: 'hidden', marginTop: 14 }}>{d.bar.map((p) => <View key={p.key} style={{ flexGrow: Math.max(p.at, 0.006), flexBasis: 0, minWidth: 3, borderRadius: 2, backgroundColor: of(p.key) }} />)}</View>}
      {d.parts.length > 0 && <View style={{ marginTop: 14, gap: 8 }}>{d.parts.map((p) => (
        <View key={p.key} accessible accessibilityLabel={`${p.name}, ${p.size}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {d.bar.length > 0 && <View style={{ width: 12, height: 12, borderRadius: 4, backgroundColor: of(p.key), ...(p.key === 'free' ? { boxShadow: `inset 0 0 0 1px ${veil(c.label, 0.22)}` } : {}) }} />}
          <T kind="small" style={{ flex: 1 }}>{p.name}</T><T kind="smallStrong" num>{p.size}</T>
        </View>
      ))}</View>}
      <View style={{ marginTop: 14, paddingTop: 14, gap: 8, borderTopWidth: 1, borderTopColor: c.sep }}>{d.folders.map((f) => (
        <View key={f.path} accessible accessibilityLabel={`${f.path}, ${f.says}`} style={{ flexDirection: 'row', alignItems: large ? 'flex-start' : 'center', gap: 10 }}>
          <View style={{ marginHorizontal: -2, marginTop: large ? 6 : 0 }}><Icon name="folder" size={16} tone="label2" /></View>
          <View style={{ flex: 1, flexDirection: large ? 'column' : 'row', columnGap: 10 }}><View style={{ flex: large ? undefined : 1 }}><T kind="small">{f.path.replace(/([\\/])/g, '$1\u200b')}</T></View><T kind="small" num tone="label2">{f.says}</T></View>
        </View>
      ))}</View>
    </View>
  );
}

/** A title and how much room it takes. It opens its page. */
export const TitleRow = ({ of: t }: { of: TitleLine }) => <Opens to={page(t.id)} before={() => prepare(t.id)}>{(open) => <Row img={<Lifts><Poster id={t.id} title={t.name} size="s" quiet /></Lifts>} title={t.name} sub={t.sub} trail={t.size} onPress={open} />}</Opens>;

// ---------- While movo answers, and when something is wrong. Each part has its own ----------

/** The place of a part that is still on its way. It comes after a moment, so a quick answer isn't preceded by a flash, and says so when it takes long. */
function Waits({ says, still, children }: { says: string; /** Another one says already that it takes long */ still?: boolean; children: ReactNode }) {
  const c = useColours(), on = useSharedValue(0), came = useAnimatedStyle(() => ({ opacity: on.value })), [slow, setSlow] = useState(false);
  useEffect(() => { on.value = withDelay(180, withTiming(1, { duration: 220, ...FADES })); const n = setTimeout(() => setSlow(true), 6000); return () => clearTimeout(n); }, []);
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={slow ? `${says}. This takes longer than usual` : says} accessibilityLiveRegion="polite">
      <Animated.View style={came}>{children}</Animated.View>
      {slow && !still && <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}><View style={{ maxWidth: '84%', paddingVertical: 10, paddingHorizontal: 18, borderRadius: 26, backgroundColor: c.card, boxShadow: '0 8px 28px rgba(0,0,0,.14)' }}><T kind="smallStrong" center>This takes longer than usual</T></View></View>}
    </View>
  );
}
function useBone() {
  const c = useColours(), breath = useBreath();
  return (wide: number | `${number}%`, high = 14, round = 6) => <Animated.View style={[{ width: wide, height: high, borderRadius: round, backgroundColor: c.fill2 }, breath]} />;
}
export function DiskBones() {
  const c = useColours(), dark = useDark(), bone = useBone();
  return (
    <Waits says="Asking the disks">
      <View style={{ borderRadius: CORNER.card(24), backgroundColor: c.card, padding: 18, gap: 14, boxShadow: LIFT.card[dark ? 'dark' : 'light'] }}>
        {bone('52%', 26, 8)}{bone('86%')}<View style={{ marginVertical: 4 }}>{bone('100%', 14, 7)}</View>{[0, 1, 2, 3].map((i) => <View key={i}>{bone('100%')}</View>)}
        <View style={{ height: 1, backgroundColor: c.sep }} />{[0, 1, 2].map((i) => <View key={i}>{bone('100%')}</View>)}
      </View>
    </Waits>
  );
}
export function RowBones({ n, still }: { n: number; still?: boolean }) {
  const c = useColours(), dark = useDark(), bone = useBone();
  return (
    <Waits says="Loading the titles" still={still}>
      <View style={{ borderRadius: SIZE.card, backgroundColor: c.card, boxShadow: LIFT.card[dark ? 'dark' : 'light'] }}>{Array.from({ length: n }, (_, i) => (
        <View key={i} style={{ height: 80, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 }}>{bone(40, 60, 6)}<View style={{ flex: 1, gap: 9 }}>{bone('62%', 13)}{bone('38%', 13)}</View></View>
      ))}</View>
    </Waits>
  );
}

/** One part didn't come. The others stay as they are. */
export function Broken({ title, what, of: q }: { title: string; /** What movo didn't answer with */ what: string; of: { error: unknown; refetch: () => unknown } }) {
  const [busy, setBusy] = useState(false), silent = q.error instanceof ApiProblem && q.error.code === 'offline';
  return (
    <Note tone="need" title={title} actions={<Button busy={busy} onPress={() => { setBusy(true); void Promise.resolve(q.refetch()).finally(() => setBusy(false)); }}>{busy ? 'Trying' : 'Try again'}</Button>}>
      {silent ? "movo didn't answer in time." : `movo answered, but not with ${what}.`}
    </Note>
  );
}
