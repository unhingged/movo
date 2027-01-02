import { useRef, useState, type ComponentRef } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useCalm } from '@/look';
import { useReading } from './focus';
import { frame } from './keep';
import { FADES } from './move';
import { pt, SHEET } from './pt';
import { Spot } from './Spot';
import { W } from './W';

/** From its edges to the words: the first line stands a little higher than the sides are wide */
const HIGH = 460, INTO = 40, TOP = 31;
/** A long text, only to be read. There is no button in it: Back or OK closes it, and the arrows move it when it is longer than the screen. It comes by its light only. */
export const openText = (name: string, text: string, /** A quieter line under the name */ sub = '') => frame.open(() => <Panel name={name} text={text} sub={sub} />);
function Panel({ name, text, sub }: { name: string; text: string; sub: string }) {
  const calm = useCalm(), [tall, setTall] = useState(0), list = useRef<ComponentRef<typeof ScrollView>>(null), at = useRef(0), most = HIGH - TOP - INTO;
  useReading((way) => { at.current = Math.max(0, Math.min(tall - most, at.current + way * 150)); list.current?.scrollTo({ y: pt(at.current), animated: !calm }); });
  return (
    <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View entering={FadeIn.duration(350).reduceMotion(FADES)} style={{ borderRadius: pt(35), backgroundColor: SHEET.ground, borderWidth: pt(0.5), borderColor: 'rgba(255,255,255,.16)', boxShadow: `0 ${pt(40)}px ${pt(90)}px ${pt(-10)}px rgba(0,0,0,.7)` }}>
        <Spot look="own" first round={pt(35)} role="text" label={[name, sub, text].filter(Boolean).join('. ')} hint="Closes it" onPress={() => frame.shut()} inner={{ width: pt(450), minHeight: pt(sub ? 230 : 200), maxHeight: pt(HIGH), paddingTop: pt(TOP), paddingBottom: pt(INTO) }}>
          <ScrollView ref={list} focusable={false} scrollEnabled={tall > most + 1} showsVerticalScrollIndicator={false} style={{ flexGrow: 0, maxHeight: pt(most) }} onContentSizeChange={(_w, h) => setTall(h / pt(1))} contentContainerStyle={{ paddingHorizontal: pt(INTO) }}>
            <W size={15.5} high={20} weight="700">{name}</W>
            {sub !== '' && <W size={12.5} high={16} weight="500" style={{ marginTop: pt(6.5), color: 'rgba(255,255,255,.6)' }}>{sub}</W>}
            <W size={12.5} high={16} weight="500" style={{ marginTop: pt(sub ? 16.5 : 12), color: 'rgba(255,255,255,.75)' }}>{text}</W>
          </ScrollView>
        </Spot>
      </Animated.View>
    </View>
  );
}
