import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../api/session';
import { Button } from '../kit/Button';
import { CORNER, Icon, LIFT, T, useColours, useDark } from '../look';
import { NOUN } from './about';
import { openWays } from './open';
import { againSays, homeOf, typed } from './words';

/** movo answers and doesn't know the sign-in any more. That is another page than "it doesn't answer", without the head on it. */
export function Again({ onSignIn }: { onSignIn: () => void }) {
  const c = useColours(), dark = useDark(), { name } = useSession(), { top, bottom } = useSafeAreaInsets();
  return (
    <ScrollView alwaysBounceVertical={false} style={{ flex: 1, backgroundColor: c.ground }} contentInsetAdjustmentBehavior="never" contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingTop: top + 12, paddingBottom: bottom + 12, paddingHorizontal: 24 }}>
      <View style={{ width: 76, height: 76, borderRadius: CORNER.sign(76, 24), marginBottom: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: c.card, boxShadow: LIFT.card[dark ? 'dark' : 'light'] }}><Icon name="key" size={34} tone="label2" bold={1.6} /></View>
      <T kind="name" center accessibilityRole="header">Sign in again</T>
      <T tone="label2" center style={{ maxWidth: 340, marginTop: 6, marginBottom: 24 }}>{againSays(homeOf(typed(name)), NOUN)}</T>
      <View style={{ width: '100%', maxWidth: 354, gap: 10 }}><Button main big wide onPress={onSignIn}>Sign in</Button><Button big wide onPress={() => openWays('ways')}>Other ways</Button></View>
    </ScrollView>
  );
}
