import { useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { firstOf } from './begin';
import { pt } from './pt';
import { W, type WProps } from './W';

/**
 * The first lines of a long text, and "more" at the end of the last one when that isn't all of it. Whoever wants the rest presses OK (stage/Panel.tsx), so what it lies in has to be something one can choose.
 * The lines are where the TV itself breaks them. They are known a moment after the text is drawn: until then it ends with three dots, in the same place.
 */
export function Begins({ children: all, lines, size, high, weight = '500', colour = '#fff', more = 'rgba(255,255,255,.6)', style }: { children: string; lines: number; colour?: string; /** The colour of "more" */ more?: string; style?: StyleProp<ViewStyle> } & Required<Pick<WProps, 'size' | 'high'>> & Pick<WProps, 'weight'>) {
  const text = all.replace(/\s+/g, ' ').trim(), begins = text.slice(0, lines * 160), [drawn, setDrawn] = useState<{ of: string; lines: string[] }>(), cut = drawn?.of === begins ? firstOf(drawn.lines, lines, begins.length < text.length) : undefined;
  const look = { size, high, weight, style: { color: colour } } as const;
  return (
    <View style={style}>
      {/* Only to learn where its lines end */}
      <W {...look} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onTextLayout={(e) => { const now = e.nativeEvent.lines.map((l) => l.text); setDrawn((was) => (was?.of === begins && was.lines.join('\n') === now.join('\n') ? was : { of: begins, lines: now })); }} style={{ position: 'absolute', left: 0, right: 0, opacity: 0 }}>{begins}</W>
      {cut ? (
        <>
          {cut.whole.map((l, i) => <W key={i} {...look} numberOfLines={1}>{l}</W>)}
          <View style={{ flexDirection: 'row' }}><W {...look} numberOfLines={1} style={{ color: colour, flexShrink: 1 }}>{cut.last}</W><W size={size} high={high} weight="700" style={{ color: more, marginLeft: pt(5) }}>more</W></View>
        </>
      ) : <W {...look} numberOfLines={lines}>{text}</W>}
    </View>
  );
}
