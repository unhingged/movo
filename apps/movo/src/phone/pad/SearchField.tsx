import { useRouter } from 'expo-router';
import type { ComponentRef, Ref } from 'react';
import { ActivityIndicator, TextInput, View } from 'react-native';
import { Press } from '@/kit';
import { Icon, LIFT, T, useColours, useDark } from '@/look';

const WORDS = { fontFamily: 'MovoSans-SemiBold', fontSize: 21, letterSpacing: -0.46 } as const, /** What stands there before somebody types is lighter */ EMPTY = { fontFamily: 'MovoSans-Regular' } as const;
const useBox = () => { const c = useColours(), dark = useDark(); return { flex: 1, minHeight: 56, borderRadius: 28, paddingLeft: 20, paddingRight: 9, flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: c.card, boxShadow: LIFT.card[dark ? 'dark' : 'light'] } as const; };

/** The field of the search on a tablet. It is the title of its page. */
export function SearchField({ value, onChange, onEnter, busy, input }: { value: string; onChange: (text: string) => void; onEnter: () => void; busy: boolean; input: Ref<ComponentRef<typeof TextInput>> }) {
  const c = useColours(), dark = useDark();
  return (
    <View style={useBox()}>
      {busy ? <ActivityIndicator size="small" color={c.label2} /> : <Icon name="search" size={21} tone="label2" />}
      <TextInput ref={input} testID="Search" value={value} onChangeText={onChange} onSubmitEditing={onEnter} placeholder="Movies, series, people" placeholderTextColor={c.label2} accessibilityLabel="Search movies, series and people" autoCapitalize="none" autoCorrect={false} spellCheck={false} returnKeyType="search" keyboardAppearance={dark ? 'dark' : 'light'} selectionColor={c.focus} maxFontSizeMultiplier={1.6} style={[WORDS, !value && EMPTY, { flex: 1, minHeight: 54, paddingVertical: 8, color: c.label }]} />
      {value !== '' && <Press label="Clear the search" round={22} onPress={() => onChange('')}><View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={17} tone="label2" /></View></Press>}
    </View>
  );
}

/** On a page further in, the same field leads back to the search. */
export function ToSearch() {
  const router = useRouter(), box = useBox();
  return <Press role="link" label="Search movies, series and people" round={28} sink={0.99} style={{ flex: 1 }} onPress={() => router.navigate({ pathname: '/search', params: { type: String(Date.now()) } })}><View style={box}><Icon name="search" size={21} tone="label2" /><T tone="label2" numberOfLines={1} maxFontSizeMultiplier={1.6} style={[WORDS, EMPTY, { lineHeight: 28, flexShrink: 1 }]}>Movies, series, people</T></View></Press>;
}
