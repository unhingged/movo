import { short } from '@/api/address';
import { session } from '@/api/session';
import { View } from 'react-native';
import { Sign } from '../stage/Sign';
import { W } from '../stage/W';
import { C, pt } from '../stage/pt';
import { Acts, Come, Go, Head, Lead, Left, Steps } from './parts';
import type { Way } from './way';

/** An invite opens on a phone or in a browser, because making an account takes typing. */
export function Invite({ way }: { way: Way }) {
  const { base } = session(), { found, look } = way.homes, at = way.homes.found[0]?.at ?? (base ? short(base) : '192.168.1.20:6686');
  return (
    <>
      <Left>
        <Come><Head>Open your invite on your phone</Head></Come>
        <Come i={1}><Lead>Making an account takes a name and a password, and that is easier there.</Lead></Come>
        <Come i={2}><Steps>{['Press the link in the message you got.', 'Choose your name and your password.', 'Come back here, and sign in with your phone.']}</Steps></Come>
        <Come i={3}><Acts><Go main first icon="phone" onPress={() => (look === 'found' ? way.pick(found[0]!) : way.go(look === 'two' ? 'homes' : 'find'))}>Sign in with your phone</Go></Acts></Come>
      </Left>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', right: pt(74), top: 0, bottom: 0, width: pt(330), justifyContent: 'center' }}><Come i={2} style={{ padding: pt(26), gap: pt(8), borderRadius: pt(34), backgroundColor: 'rgba(23,24,27,.9)', boxShadow: `inset 0 ${pt(0.5)}px 0 rgba(255,255,255,.16), 0 0 0 ${pt(0.5)}px rgba(255,255,255,.09), 0 ${pt(12)}px ${pt(24)}px ${pt(-6)}px rgba(0,0,0,.5)` }}>
        <View style={{ paddingVertical: pt(10), paddingHorizontal: pt(15), borderRadius: pt(22), backgroundColor: C.fill }}><W size={17} high={23}>I made you an account for our movies. Press this on your phone.</W></View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(12), paddingVertical: pt(12), paddingHorizontal: pt(14), borderRadius: pt(22), backgroundColor: C.fill2 }}>
          <View style={{ width: pt(44), height: pt(44), borderRadius: pt(11), alignItems: 'center', justifyContent: 'center', backgroundColor: C.label, paddingBottom: pt(3) }}><W size={25} high={28} weight="700" style={{ color: '#111316', fontWeight: '800', letterSpacing: pt(-1.25) }}>m</W></View>
          <View style={{ flex: 1 }}><W size={17} high={23} weight="600">An invite to movo</W><W size={14} high={19} tone="label2" numberOfLines={1} style={{ textDecorationLine: 'underline' }}>{`${at}/join`}</W></View>
        </View>
      </Come></View>
    </>
  );
}
