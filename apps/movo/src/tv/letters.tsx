import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useCalm } from '@/look';
import { focusOn, LINE } from './stage/focus';
import { C, pt, SIDE } from './stage/pt';
import { Sign } from './stage/Sign';
import { LETTERS as L } from './stage/sizes';
import { Spot } from './stage/Spot';
import { useWithin } from './stage/Step';
import { useKeyboard } from './stage/Typing';
import { useInk, W } from './stage/W';
import { Way } from './stage/Way';

/** Before somebody types: paler than what they type, and still easy to read on the lightest part of the ground. */
const PALE = { color: 'rgba(255,255,255,.56)' };
const ABC = [...'abcdefghijklmnopqrstuvwxyz'], DIGITS = [...'1234567890'];

/** The top of search, as on the TV itself: what somebody types, large and without a field around it, and under that every letter in one line. The sign before them opens the TV's own keyboard, which also takes the voice and the phone. */
export function Letters({ text, onText, onDone, down }: { text: string; onText: (t: string) => void; onDone: () => void; /** Down from any letter gets to this, where what stands under them doesn't fill the width */ down?: unknown }) {
  const { frame, open, field } = useKeyboard({ text, onText, onDone, label: 'Search', above: 'Movies, series, people', autoCapitalize: 'none', returnKeyType: 'search' });
  // The key grows with its letter. Lower than its line, it cuts a g off and it reads like an a
  const by = Math.max(1, Math.min(1.3, useWindowDimensions().fontScale)), [digits, setDigits] = useState(false), row = useWithin(), a = useRef<ComponentRef<typeof View>>(null), was = useRef(text);
  // The words changed from somewhere else, and what was pressed there is gone: on with the letters
  useEffect(() => { if (was.current !== text && !row.on && !field) focusOn(a.current); was.current = text; }, [text]);
  const key = (name: string, middle: number, inside: ReactNode, does: () => void, more: { wide?: readonly [number, number]; first?: boolean; onHold?: () => void; at?: typeof frame } = {}) => {
    const wide = more.wide ? more.wide[0] : L.key[0] * by, high = more.wide ? more.wide[1] * by : L.key[1] * by;
    return <View key={name} style={{ position: 'absolute', left: pt(middle - wide / 2) - SIDE, top: pt((L.key[1] * by - high) / 2) }}><Spot ref={more.at} look={more.wide ? 'wide' : 'letter'} round={pt(more.wide ? 4 : 8)} ground={more.wide && C.fill2} first={more.first} label={name} onPress={does} onHold={more.onHold} hold="Clear" inner={{ width: pt(wide), height: pt(high), alignItems: 'center', justifyContent: 'center' }}>{inside}</Spot></View>;
  };
  const small = (word: string) => <W size={L.small[0]} high={L.small[1]} weight="600" numberOfLines={1}>{word}</W>;
  return (
    <View>
      <View accessible accessibilityRole="search" accessibilityLabel={text ? `Search. ${text}` : 'Search'} style={{ height: pt(L.words[1] * by), marginTop: pt(L.top), flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ width: pt(L.from) - SIDE, paddingLeft: pt(L.sign.left) - SIDE }}><Sign name="search" size={L.sign.size} bold={2.6} color={PALE.color} /></View>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
          <W size={L.words[0]} high={L.words[1]} weight="700" numberOfLines={1} ellipsizeMode="head" style={[{ flexShrink: 1 }, !text && PALE]}>{text ? text.replace(/ $/, ' ') : 'Movies, series, people'}</W>
          {text !== '' && <Caret />}
        </View>
        {/* Only while somebody is at the letters, and before the first one: then there is room for it */}
        {!text && row.on && <View style={{ flexDirection: 'row', alignItems: 'center', gap: pt(5) }}>{['Choose', '', 'to speak or use your phone'].map((w) => (w ? <W key={w} size={L.help[0]} high={L.help[1]} weight="500" numberOfLines={1} style={PALE}>{w}</W> : <Sign key="mic" name="mic" size={L.help[0]} color={PALE.color} />))}</View>}
      </View>
      <View {...LINE} onFocus={row.onFocus} onBlur={row.onBlur} style={{ height: pt(L.key[1] * by), marginTop: pt(L.under) }}>
        {key('Speak or use your phone', L.at.mic, <Sign name="mic" size={15} tone="label2" />, open, { at: frame })}
        {key(digits ? 'Letters' : 'Numbers', L.at.digits, small(digits ? 'abc' : '123'), () => setDigits(!digits), { wide: L.digits })}
        {key('Space', L.at.space, small('space'), () => onText(text && !text.endsWith(' ') ? `${text} ` : text), { wide: L.space })}
        {(digits ? DIGITS : ABC).map((l, i) => key(l, L.at.first + i * L.step, <W size={L.letter} high={L.line} tone="label2" style={{ transform: [{ translateY: -pt(L.up) }] }}>{l}</W>, () => onText(text + l), l === 'a' ? { first: true, at: a } : {}))}
        {key('Delete a letter', L.at.delete, <Sign name="backspace" size={25} tone="label2" />, () => onText(text.slice(0, -1)), { onHold: () => onText('') })}
      </View>
      <View style={{ height: pt(0.5), marginTop: pt(L.over), marginBottom: pt(L.after), backgroundColor: 'rgba(255,255,255,.28)' }} />
      {/* Only from the letters: on the way back up it would hold somebody where they are */}
      <Way to={row.on ? down : null} style={{ position: 'absolute', left: -SIDE, right: -SIDE, bottom: 0, height: pt(1) }} />
      {field}
    </View>
  );
}
function Caret() {
  const c = useInk(), calm = useCalm();
  return <Animated.View style={[{ width: pt(2.5), height: pt(30), marginLeft: pt(2), borderRadius: pt(1.25), backgroundColor: c.label }, !calm && { animationName: { '0%': { opacity: 1 }, '50%': { opacity: 1 }, '51%': { opacity: 0 }, '100%': { opacity: 0 } }, animationDuration: '1.1s', animationIterationCount: 'infinite' }]} />;
}
