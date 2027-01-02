import { Children, type ReactNode } from 'react';
import { View } from 'react-native';
import { Icon, T, useColours } from '@/look';

export interface Step { title: string; text?: ReactNode; inside?: ReactNode; /** Behind somebody: it gets a tick instead of its number */ done?: boolean; /** Not yet: something before it comes first */ later?: boolean }

/** A numbered list to follow from the top, with the fields right where they are needed. It stands on the page itself, without a card around it. */
export function Steps({ steps }: { steps: (Step | null | false | undefined)[] }) {
  const c = useColours(), all = steps.filter((s): s is Step => !!s);
  return (
    <View style={{ marginBottom: 8 }}>
      {all.map((s, i) => (
        <View key={s.title} style={{ flexDirection: 'row', gap: 14, opacity: s.later ? 0.5 : 1 }}>
          <View style={{ alignItems: 'center' }}>
            <View accessible accessibilityLabel={`Step ${i + 1}${s.done ? ', done' : ''}`} style={{ minWidth: 30, minHeight: 30, borderRadius: 30, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, backgroundColor: s.done ? c.ready : c.fill }}>{s.done ? <Icon name="check" size={16} color={c.card} bold={3} /> : <T kind="smallStrong" num>{i + 1}</T>}</View>
            {i < all.length - 1 && <View style={{ flex: 1, width: 1, marginVertical: 6, backgroundColor: c.sep }} />}
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 4, paddingTop: 4, paddingBottom: i < all.length - 1 ? 24 : 0 }}>
            <T kind="strong">{s.title}</T>
            {typeof s.text === 'string' ? <T tone="label2">{s.text}</T> : s.text}
            {Children.count(s.inside) > 0 && !!s.inside && <View style={{ marginTop: 8, gap: 12 }}>{s.inside}</View>}
          </View>
        </View>
      ))}
    </View>
  );
}
