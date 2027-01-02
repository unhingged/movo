import { Platform, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Qr } from '@/kit/Qr';
import { useCalm } from '@/look';
import { C, INSET, pt } from '../stage/pt';
import { Sign } from '../stage/Sign';
import { W } from '../stage/W';
import { Come, POP } from './parts';

const MONO = Platform.OS === 'ios' ? 'Menlo-Bold' : 'monospace';
/** The picture for the camera, the code in two times three letters, and how long both work. */
export function Card({ code, link, late, says }: { code: string; link: string; late: boolean; says: string }) {
  const calm = useCalm(), letters = late || !code ? [...'------'] : [...code].slice(0, 8);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', right: pt(78), top: pt(48), width: pt(320) }}><Come i={2} style={{ alignItems: 'center' }}>
      <View style={{ width: pt(270), height: pt(270), borderRadius: pt(34), alignItems: 'center', justifyContent: 'center', backgroundColor: late ? 'rgba(255,255,255,.12)' : code ? '#ffffff' : C.fill, boxShadow: late || !code ? undefined : `0 ${pt(30)}px ${pt(60)}px ${pt(-20)}px rgba(0,0,0,.8)` }}>
        {!!code && <View accessible={!late} accessibilityElementsHidden={late} style={{ opacity: late ? 0.12 : 1 }}><Qr text={link} size={pt(254)} label="A picture for your phone's camera" /></View>}
        {late && <View style={{ position: 'absolute' }}><Sign name="clock" size={74} bold={1.6} /></View>}
      </View>
      <View accessible accessibilityRole="image" accessibilityLabel={late || !code ? 'No code' : `Code ${[...code].join(' ')}`} style={{ flexDirection: 'row', gap: pt(7), marginTop: pt(24) }}>{letters.map((x, i) => (
        <Animated.View key={`${i}${x}`} style={[{ width: pt(47), height: pt(64), borderRadius: pt(13), marginLeft: i === letters.length / 2 ? pt(14) : 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,.1)', boxShadow: INSET }, !calm && { animationName: { from: { opacity: 0, transform: [{ translateY: pt(9) }, { scale: 0.8 }] }, to: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] } }, animationDuration: 300, animationDelay: 200 + i * 50, animationTimingFunction: POP, animationFillMode: 'backwards' }]}>
          <W size={late || !code ? 34 : 50} high={64} maxFontSizeMultiplier={1} tone={late || !code ? 'label3' : 'label'} style={{ fontFamily: MONO, fontWeight: '700', letterSpacing: 0 }}>{x}</W>
        </Animated.View>
      ))}</View>
      <W size={16} high={22} tone="label2" num accessibilityLiveRegion="polite" style={{ marginTop: pt(16) }}>{says}</W>
    </Come></View>
  );
}
