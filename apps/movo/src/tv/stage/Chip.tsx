import { Children, type ReactNode } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { useCard } from './Glow';
import { EDGE, pt, SIDE } from './pt';
import { Block } from './Room';
import { Spot, type SpotProps } from './Spot';
import { W } from './W';

/** A word to press, on a card of its own. */
export function Chip({ children, on, ...rest }: Pick<SpotProps, 'onPress' | 'onFocus' | 'first' | 'role'> & { children: string; /** It is the one that counts */ on?: boolean }) {
  const card = useCard();
  return <Spot look="button" round={pt(16.5)} ground={on ? 'rgba(255,255,255,.26)' : card} edge={EDGE} label={children} state={on === undefined ? undefined : { selected: on }} {...rest} inner={{ height: pt(33), paddingHorizontal: pt(15), justifyContent: 'center' }}><W size={14.5} high={19} weight="600" numberOfLines={1} style={Platform.OS === 'ios' && { letterSpacing: pt(-0.3) }}>{children}</W></Spot>;
}
/** Many of them in a line that runs to the side. */
Chip.Row = function ChipRow({ children, after = 30 }: { children: ReactNode; after?: number }) {
  return (
    <Block style={{ marginHorizontal: -SIDE, marginBottom: pt(after - 18) }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToAlignment={'item' as never} removeClippedSubviews={false} style={{ overflow: 'visible' }} contentContainerStyle={{ paddingHorizontal: SIDE, paddingBottom: pt(18), gap: pt(12) }}>
        {Children.map(children, (x) => <View collapsable={false} {...{ scrollSnapAlign: 'center' }}>{x}</View>)}
      </ScrollView>
    </Block>
  );
};
