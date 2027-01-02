import { StyleSheet, View } from 'react-native';
import type { Told } from '@/player';
import { C, pt } from '../stage/pt';
import { Title, W } from '../stage/W';
import { Btn, Ic, INK, type Sign } from './kit';
import { Pane } from './Pane';

/** What is wrong in a sentence, and a button that helps. Nothing else lies there meanwhile. */
export function Wrong({ told: t, on }: { told: Told; on: string | null }) {
  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,.58)', alignItems: 'center', justifyContent: 'center' }]}>
      <View style={{ width: pt(560), paddingTop: pt(38), paddingHorizontal: pt(40), paddingBottom: pt(34), alignItems: 'center' }}>
        <Pane thick round={36} />
        <View style={{ marginBottom: pt(17) }}><Ic name={t.icon as Sign} size={46} color={t.bad ? C.fail : C.need} /></View>
        <Title size={30} high={36} tight={-0.0365} center style={{ fontFamily: 'MovoSans-Bold' }}>{t.title}</Title>
        {t.text.map((x) => <W key={x} size={18} high={25} center style={{ marginTop: pt(10), color: INK.grey }}>{x}</W>)}
        <View style={{ flexDirection: 'row', gap: pt(16), marginTop: pt(26) }}>
          <Btn on={on === 'main'} main label={`${t.main.text}. ${t.title}. ${t.text.join(' ')}`}>{t.main.text}</Btn>
          {t.second && <Btn on={on === 'second'}>{t.second.text}</Btn>}
        </View>
      </View>
    </View>
  );
}
