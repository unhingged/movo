import { useNavigation } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, TextInput, View } from 'react-native';
import { CORNER, Icon, mix, SIZE, T, useColours, useDark, useWide } from '@/look';

/** An iPad shows the plain number pad as a small window, right over the words above the boxes. */
const DIGITS = Platform.OS === 'ios' && Platform.isPad ? 'numbers-and-punctuation' : 'number-pad';

/** Letters and numbers of a TV's code, or the digits of one for a new password, however somebody types or pastes them. */
export const tidy = (text: string, letters?: boolean) => text.toUpperCase().replace(letters ? /[^A-Z0-9]/g : /\D/g, '').slice(0, 6);

/** Six boxes for a code. It is one field for the keyboard, for pasting and for a screen reader. */
export function Code({ label, value, onChange, letters, error, help, busy, first, onGo }: { label: string; value: string; onChange: (value: string) => void; letters?: boolean; error?: string; help?: string; busy?: boolean; first?: boolean; onGo?: () => void }) {
  const c = useColours(), dark = useDark(), wide = useWide(), [on, setOn] = useState(false), ref = useRef<ComponentRef<typeof TextInput>>(null), nav = useNavigation();
  // A sheet that closes on the way here takes the keyboard along, so it is asked for again once the page has arrived
  useEffect(() => (first ? nav.addListener('transitionEnd' as never, () => { if (nav.isFocused() && !ref.current?.isFocused()) ref.current?.focus(); }) : undefined), [first, nav]);
  return (
    <View style={{ marginBottom: 18 }}>
      <View style={{ height: 66, maxWidth: wide ? 420 : undefined }}>
        <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ flexDirection: 'row', gap: 8, opacity: busy ? 0.55 : 1 }}>
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const here = on && !busy && i === Math.min(value.length, 5);
            return <View key={i} style={{ flex: 1, height: 66, marginLeft: i === 3 ? 10 : 0, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.card, borderWidth: here ? 2 : 1, borderColor: error ? c.fail : here ? c.focus : c.label3 }}><T maxFontSizeMultiplier={1.2} num style={{ fontSize: 28, lineHeight: 34, fontWeight: '700' }}>{value[i] ?? ''}</T></View>;
          })}
        </View>
        <TextInput ref={ref} testID={label} accessibilityLabel={[label, error ?? help].filter(Boolean).join('. ')} value={value} onChangeText={(t) => onChange(tidy(t, letters))} autoFocus={first} editable={!busy} caretHidden
          keyboardType={letters ? 'default' : DIGITS} autoCapitalize={letters ? 'characters' : 'none'} autoCorrect={false} spellCheck={false} autoComplete={letters ? 'off' : 'one-time-code'} textContentType={letters ? 'none' : 'oneTimeCode'} returnKeyType={letters ? 'go' : undefined /* Over digits it would be a bar with one more button */} keyboardAppearance={dark ? 'dark' : 'light'}
          onSubmitEditing={onGo} onFocus={() => setOn(true)} onBlur={() => setOn(false)} style={{ position: 'absolute', inset: 0, color: 'transparent', fontSize: 28, letterSpacing: 24, paddingHorizontal: 16, /* Android draws a text that was brought along although it has no colour. A little is left, or a screen reader would pass it by */ ...(Platform.OS === 'android' ? { opacity: 0.02 } : {}) }} />
      </View>
      {error ? <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}><Icon name="warn" size={SIZE.iconSmall} tone="fail" grows /><T kind="small" tone="fail" style={{ flex: 1 }}>{error}</T></View>
        : help && <T kind="small" tone="label2" style={{ marginTop: 10 }}>{help}</T>}
    </View>
  );
}

/** The code that a TV shows, as large as it stands there. It is written with a gap after three, and however somebody types it. */
export function TvCode({ value, onChange, error, help, busy, first }: { value: string; onChange: (value: string) => void; error?: string; help: string; busy?: boolean; first?: boolean }) {
  const c = useColours(), dark = useDark(), [on, setOn] = useState(false), label = 'Code on the TV';
  return (
    <View style={{ marginBottom: 14 }}>
      <T accessible={false} importantForAccessibility="no" style={{ fontWeight: '600', marginHorizontal: 2, marginBottom: 8 }}>{label}</T>
      {/* Not collapsable: when it turns weaker, the field would move to another view of the device and lose the keyboard */}
      <View collapsable={false} style={{ height: 74, borderRadius: CORNER.card(22, 11), borderWidth: on ? 2 : 1, borderColor: error ? c.fail : on ? c.focus : c.label3, backgroundColor: c.card, opacity: busy ? 0.55 : 1, justifyContent: 'center' }}>
        <TextInput testID={label} accessibilityLabel={[label, error ?? help].join('. ')} value={value.length > 3 ? `${value.slice(0, 3)} ${value.slice(3)}` : value} onChangeText={(t) => onChange(tidy(t, true))} autoFocus={first}
          placeholder="4K7 M2P" placeholderTextColor={mix(c.label3, c.card, 0.55)} autoCapitalize="characters" autoCorrect={false} spellCheck={false} autoComplete="off" textContentType="none" keyboardAppearance={dark ? 'dark' : 'light'} selectionColor={c.focus} onFocus={() => setOn(true)} onBlur={() => setOn(false)}
          maxFontSizeMultiplier={1.2} style={{ height: 70, paddingVertical: 0, paddingLeft: 6, textAlign: 'center', color: c.label, fontFamily: Platform.OS === 'ios' ? 'ui-monospace' : 'monospace', fontWeight: '600', fontSize: 34, letterSpacing: 6 }} />
      </View>
      {error ? <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ flexDirection: 'row', gap: 7, marginTop: 10, marginHorizontal: 2 }}><Icon name="warn" size={SIZE.iconSmall} tone="fail" grows /><T tone="fail" style={{ flex: 1 }}>{error}</T></View>
        : <T tone="label2" accessibilityLiveRegion="polite" style={{ marginTop: 10, marginHorizontal: 2 }}>{help}</T>}
    </View>
  );
}
