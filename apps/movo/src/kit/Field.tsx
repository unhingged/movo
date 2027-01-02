import { useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Platform, TextInput, View, type TextInputProps } from 'react-native';
import { DEVICE } from '../api/device';
import { CORNER, haptic, Icon, px, SIZE, T, TEXT, useColours, useDark, useLarge } from '../look';
import { Press } from './Press';

type Input = ComponentRef<typeof TextInput>;
type Auto = 'name' | 'email' | 'password' | 'new' | 'code' | 'address' | 'off';
const AUTO: Record<Auto, Partial<TextInputProps>> = {
  name: { autoComplete: 'username', textContentType: 'username' },
  email: { autoComplete: 'email', textContentType: 'emailAddress', keyboardType: 'email-address' },
  password: { autoComplete: 'current-password', textContentType: 'password' },
  new: { autoComplete: 'new-password', textContentType: 'newPassword', passwordRules: 'minlength: 8;' },
  code: { autoComplete: 'one-time-code', textContentType: 'oneTimeCode', keyboardType: 'number-pad' },
  address: { autoComplete: 'off', textContentType: 'URL', keyboardType: Platform.OS === 'ios' ? 'url' : 'default' },
  off: { autoComplete: 'off' },
};

export interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** An example of what to type. Not the only place for something people need to know: it goes away */
  hint?: string;
  help?: string;
  error?: string;
  /** What the device may fill in, and which keys it shows */
  auto?: Auto;
  /** A password: with an eye to look at it */
  secret?: boolean;
  /** The label is only read out, for a search */
  bare?: boolean;
  end?: ReactNode;
  disabled?: boolean;
  first?: boolean;
  lines?: number;
  /** The key at the bottom right, and what it does */
  go?: 'next' | 'go' | 'search' | 'done' | 'send';
  onGo?: () => void;
  ref?: Ref<Input>;
}

export function Field({ label, value, onChange, hint, help, error, auto = 'off', secret, bare, end, disabled, first, lines, go = 'done', onGo, ref }: FieldProps) {
  const c = useColours(), dark = useDark(), tv = DEVICE.tv, [on, setOn] = useState(false), [seen, setSeen] = useState(false);
  return (
    <View style={{ marginBottom: tv ? px(34) : 18 }}>
      {!bare && <T kind="strong" style={{ marginBottom: tv ? px(12) : 7 }} accessible={false} importantForAccessibility="no">{label}</T>}
      <View style={{ minHeight: SIZE.buttonBig, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: tv ? px(26) : 14, paddingRight: 6, borderRadius: bare ? 99 : CORNER.card(SIZE.box), backgroundColor: c.card, borderWidth: tv ? px(4) : 1, borderColor: error ? c.fail : on ? c.focus : tv ? 'transparent' : c.label3, opacity: disabled ? 0.5 : 1 }}>
        <TextInput
          ref={ref} value={value} onChangeText={onChange} placeholder={hint} placeholderTextColor={c.label2} editable={!disabled} autoFocus={first} hasTVPreferredFocus={first}
          testID={label} accessibilityLabel={[label, error ?? help].filter(Boolean).join('. ')} autoCapitalize="none" autoCorrect={false} spellCheck={false} secureTextEntry={secret && !seen} multiline={!!lines} numberOfLines={lines}
          returnKeyType={go} submitBehavior={go === 'next' ? 'submit' : lines ? 'newline' : 'blurAndSubmit'} onSubmitEditing={onGo} keyboardAppearance={dark ? 'dark' : 'light'} selectionColor={c.focus} onFocus={() => setOn(true)} onBlur={() => setOn(false)}
          {...AUTO[auto]} style={[TEXT.body, { lineHeight: undefined, flex: 1, minHeight: SIZE.buttonBig - 2, paddingVertical: 10, /* Android has some of its own */ paddingHorizontal: 0, color: c.label }]}
        />
        {secret && !!value && !tv && <Press label={seen ? 'Hide the password' : 'Show the password'} onPress={() => { haptic.choose(); setSeen(!seen); }} style={{ width: SIZE.hit, height: SIZE.hit }}><View style={{ height: SIZE.hit, alignItems: 'center', justifyContent: 'center' }}><Icon name={seen ? 'eyeoff' : 'eye'} tone="label2" /></View></Press>}
        {end}
      </View>
      {error ? <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ flexDirection: 'row', gap: 6, marginTop: 7 }}><Icon name="warn" size={SIZE.iconSmall} tone="fail" grows /><T kind="small" tone="fail" style={{ flex: 1 }}>{error}</T></View>
        : help && <T kind="small" tone="label2" style={{ marginTop: 7 }}>{help}</T>}
    </View>
  );
}

/** Two to five choices of one kind, side by side. With very large text they go under each other. */
export function Seg<V extends string>({ label, items, value, onChange, high = SIZE.hit, fit }: { /** Each as wide as its words, where there is room beside them */ fit?: boolean; label: string; items: [value: V, text: string][]; value: V; onChange: (value: V) => void; /** Each of them, on a phone */ high?: number }) {
  const c = useColours(), large = useLarge(), tv = DEVICE.tv;
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: large ? 'column' : 'row', padding: tv ? 0 : 3, gap: tv ? px(14) : 0, borderRadius: large ? SIZE.card : 99, backgroundColor: tv ? undefined : c.fill, alignSelf: tv || fit ? 'flex-start' : 'stretch' }}>
      {items.map(([k, text]) => (
        <Press key={k} role="radio" label={text} state={{ selected: k === value, checked: k === value }} bare={tv} round={99} onPress={() => { if (k !== value) { haptic.choose(); onChange(k); } }} style={tv || large || fit ? undefined : { flex: 1 }}>
          {({ focused }) => (
            // Android makes a view without a colour only once it gets one, and then forgets its round corners. collapsable={false} makes it right away
            <View collapsable={false} style={{ minHeight: tv ? px(70) : high, alignItems: 'center', justifyContent: 'center', paddingHorizontal: tv ? px(28) : fit ? 14 : 8, borderRadius: 99, backgroundColor: tv ? (focused ? '#fff' : k === value ? 'rgba(255,255,255,.9)' : 'rgba(120,126,140,.34)') : k === value ? c.chosen : 'transparent', ...(k === value && !tv ? { shadowColor: '#0e0f12', shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } } : {}) }}>
              <T kind={tv ? 'strong' : 'smallStrong'} center numberOfLines={large ? undefined : 1} style={tv && (focused || k === value) ? { color: '#0b0c0f' } : fit ? { fontSize: 16, lineHeight: 22 } : undefined}>{text}</T>
            </View>
          )}
        </Press>
      ))}
    </View>
  );
}

/** Focus the next field: const next = useNext(); <Field go="next" onGo={next.go} /> <Field ref={next.ref} /> */
export function useNext() { const ref = useRef<Input>(null); return { ref, go: () => ref.current?.focus() }; }
