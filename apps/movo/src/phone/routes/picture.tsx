import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMe } from '@/api/client';
import { useChoosing, useTaken } from '@/faces/choosing';
import { called, fewFor, holders } from '@/faces/regulars';
import { Button, Note } from '@/kit';
import { T, useColours, usePad, usePane, useWide, veil } from '@/look';
import { Beside, useBesideCovers } from '@/phone/door/Covers';
import { Brand, Title, useEnd } from '@/phone/door/parts';
import { SEEN } from '@/phone/faces/Choose';
import { Grid } from '@/phone/faces/Grid';
import { MyFace } from '@/phone/faces/MyFace';

/** Once, after somebody made their account: they have a picture already that nobody else here has, and may choose another one. Then movo says hello (welcome.tsx). */
export default function YourPicture() {
  const me = useMe().data?.person, taken = useTaken(me?.id, !!me), c = useColours();
  // It waits until movo said who has which, or that it doesn't know: the ones to choose from stay the same after that
  return <Beside>{me && (taken.data || taken.errorUpdateCount > 0) ? <Few begin={fewFor(me.picture, holders(taken.data?.taken))} /> : <View style={{ flex: 1, backgroundColor: c.ground }} />}</Beside>;
}

function Few({ begin }: { begin: string[] }) {
  const of = useChoosing(), router = useRouter(), c = useColours(), end = useEnd(), { top } = useSafeAreaInsets(), { width } = usePane(), wide = useWide(), beside = useBesideCovers(), pad = usePad(), [few] = useState(begin), { me, now } = of;
  // Whoever chose one from the whole list sees it here too, as the first
  const ids = !now || few.includes(now) ? few : [now, ...few.slice(0, 3)], most = beside ? 408 : (wide ? 520 : width) - 40, middle = { width: '100%', maxWidth: beside ? 448 : wide ? 520 : undefined, alignSelf: 'center', paddingHorizontal: 20 } as const;
  const go = <Button main big wide onPress={() => router.replace('/welcome')}>Continue</Button>;
  return (
    <View style={{ flex: 1, backgroundColor: c.ground }}>
      <ScrollView alwaysBounceVertical={false} contentInsetAdjustmentBehavior="never" contentContainerStyle={{ flexGrow: 1, justifyContent: pad ? 'center' : undefined, paddingTop: top + 54, paddingBottom: 26, alignItems: 'center', ...middle }}>
        {beside && <Brand />}
        <View style={{ alignSelf: 'stretch' }}><Title center>Your picture</Title></View>
        <T tone="label2" center style={{ marginTop: 8, marginBottom: 26, maxWidth: 340 }}>{few.length ? "movo gave you one that nobody here has. Keep it, or choose another. You can change it later in your account." : 'Every picture is taken here, so you have your letter. You can change it later in your account.'}</T>
        {of.wrong && <View style={{ alignSelf: 'stretch' }}><Note tone="fail" title={of.wrong} /></View>}
        <MyFace of={me} size={148} pencil={38} right={0} bottom={2} onPress={() => router.push({ pathname: '/sheet/account', params: { what: 'picture' } })} />
        <T kind="name" center accessibilityLiveRegion="polite" style={{ marginTop: 14, marginBottom: 22, fontSize: 21, lineHeight: 26, letterSpacing: -0.5 }}>{called(now, me.name)}</T>
        <View style={{ alignSelf: 'stretch', paddingHorizontal: 4 }}><Grid of={of} ids={ids} letter columns={5} gap={[14, 14]} tick={22} guess={most - 8} /></View>
        <Button plain words={15} style={{ alignSelf: 'center', marginTop: 14 }} onPress={() => router.push({ pathname: '/sheet/account', params: { what: 'picture' } })}>See all of them</Button>
        <T kind="small" tone="label2" center style={{ marginTop: 6 }}>{SEEN}</T>
        {beside && <View style={{ alignSelf: 'stretch', marginTop: 24 }}>{go}</View>}
      </ScrollView>
      {!beside && <View style={{ paddingBottom: end, ...middle }}>
        <LinearGradient pointerEvents="none" colors={[veil(c.ground, 0), c.ground]} style={{ position: 'absolute', left: 0, right: 0, top: -22, height: 22 }} />
        {go}
      </View>}
    </View>
  );
}
