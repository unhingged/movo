import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, TextInput, View, type TextInputProps } from 'react-native';
import { focusOn } from './focus';

interface Typed extends Pick<TextInputProps, 'keyboardType' | 'autoCapitalize' | 'returnKeyType' | 'secureTextEntry' | 'textContentType'> {
  text: string;
  onText: (t: string) => void;
  label: string;
  /** What stands above the TV's keyboard */
  above: string;
  onDone?: () => void;
  /** The keyboard of an Android TV lies over the lower half of the page. A page with its field there moves up meanwhile */
  onTyping?: (on: boolean) => void;
}

/** The TV's own keyboard, which also takes the voice and the phone. The real input is out of sight, because the TV draws a pill of its own around it. frame gets the focus back. */
export function useKeyboard({ text, onText, label, above, onDone, onTyping, ...input }: Typed) {
  const frame = useRef<ComponentRef<typeof View>>(null), [typing, setTyping] = useState(false);
  // A TV gives the focus to an input that nobody can see as well. So it only exists while the keyboard is open, and then the focus goes back to what one can see
  useEffect(() => {
    onTyping?.(typing);
    if (!typing) return;
    const shut = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => { shut.remove(); setTimeout(() => focusOn(frame.current), 30); };
  }, [typing]);
  return { frame, open: () => setTyping(true), field: typing && <TextInput autoFocus onBlur={() => setTyping(false)} value={text} onChangeText={onText} onSubmitEditing={onDone} focusable={false} accessible={false} accessibilityLabel={label} autoCorrect={false} placeholder={above} {...input} style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0.02 }} /> };
}
