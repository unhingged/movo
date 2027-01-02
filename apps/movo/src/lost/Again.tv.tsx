import { View } from 'react-native';
import { useSession } from '../api/session';
import { B } from '../tv/stage/B';
import { C, EDGE, pt } from '../tv/stage/pt';
import { Sign } from '../tv/stage/Sign';
import { Title, W } from '../tv/stage/W';
import { openWays } from './open';
import { againSays, homeOf, typed } from './words';

/** movo answers and doesn't know the sign-in any more, on a TV. */
export function Again({ onSignIn }: { onSignIn: () => void }) {
  const { name } = useSession();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: pt(76), height: pt(76), borderRadius: pt(24), marginBottom: pt(20), alignItems: 'center', justifyContent: 'center', backgroundColor: C.card, boxShadow: EDGE }}><Sign name="key" size={34} tone="label2" bold={1.6} /></View>
      <Title size={26} high={31} center accessibilityRole="header">Sign in again</Title>
      <W size={17} high={23} tone="label2" center style={{ maxWidth: pt(520), marginTop: pt(6), marginBottom: pt(24) }}>{againSays(homeOf(typed(name)), 'TV')}</W>
      <View style={{ flexDirection: 'row', gap: pt(16) }}><B main first onPress={onSignIn}>Sign in</B><B onPress={() => openWays('ways')}>Other ways</B></View>
    </View>
  );
}
