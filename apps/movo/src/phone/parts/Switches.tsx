import { ScrollView, View } from 'react-native';
import { T, useEdge } from '@/look';
import { Chip, Chips } from './Chip';

/** Several small switches next to each other, such as tags. onChange gets all that are on. bare: without its name above, which only a screen reader hears then. */
export function Switches({ label, of, onChange, bare, line }: { label: string; of: { id: string; name: string; on: boolean }[]; onChange: (on: string[]) => void; bare?: boolean; /** One line that is pushed sideways, with less room above the list */ line?: boolean }) {
  const edge = useEdge(), on = of.filter((x) => x.on).map((x) => x.id), chips = of.map((x) => <Chip key={x.id} small on={x.on} onPress={() => onChange(x.on ? on.filter((y) => y !== x.id) : [...on, x.id])}>{x.name}</Chip>);
  return (
    <View style={{ marginBottom: 18 }}>
      {!bare && <T kind="strong" style={{ marginHorizontal: 4, marginBottom: 8 }}>{label}</T>}
      {line ? <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityLabel={label} style={{ marginHorizontal: -edge }} contentContainerStyle={{ gap: 8, paddingHorizontal: edge }}>{chips}</ScrollView> : <Chips label={label}>{chips}</Chips>}
    </View>
  );
}
