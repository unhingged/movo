import { View } from 'react-native';
import { C, INSET, pt } from './pt';
import { Spot } from './Spot';
import { W } from './W';

/** One of a few, side by side. The one that counts is lighter, and what is chosen with the remote is white. */
export function Seg<K extends string>({ label, items, value, onChange, first }: { label: string; items: [K, string][]; value: K; onChange: (k: K) => void; first?: boolean }) {
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={{ flexDirection: 'row', height: pt(33), padding: pt(3), borderRadius: pt(16.5), backgroundColor: C.fill, boxShadow: INSET }}>
      {items.map(([k, name], i) => <Spot key={k} look="name" round={pt(13.5)} role="tab" label={name} state={{ selected: k === value }} first={first && !i} ground={k === value ? C.fill2 : undefined} onPress={() => onChange(k)} inner={{ minWidth: pt(104), height: pt(27), paddingHorizontal: pt(14), alignItems: 'center', justifyContent: 'center' }}><W size={14.5} high={19} weight="600">{name}</W></Spot>)}
    </View>
  );
}
