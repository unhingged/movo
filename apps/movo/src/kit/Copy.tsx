import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { View } from 'react-native';
import { problem } from '../api/client';
import { haptic } from '../look';
import { useBeside, WrongHere } from './Beside';
import { Button, type ButtonProps } from './Button';

/** Copies, and says so itself for two seconds. text: what, or how to get it. */
export function CopyButton({ text, children = 'Copy', label, style, ...rest }: Omit<ButtonProps, 'onPress' | 'icon' | 'busy'> & { text: string | (() => Promise<string>) }) {
  const [said, put] = useBeside(2000), [wrong, setWrong] = useState<string>(), [busy, setBusy] = useState(false);
  const press = async () => {
    setWrong(undefined);
    try {
      let it = text;
      if (typeof it !== 'string') { setBusy(true); it = await it(); }
      await Clipboard.setStringAsync(it);
      haptic.done(); put('Copied');
    } catch (e) { haptic.wrong(); setWrong((typeof text === 'string' ? undefined : problem(e)) ?? "That couldn't be copied. Try again."); } finally { setBusy(false); }
  };
  return <View style={[{ gap: 6, alignItems: 'flex-start' }, style]}><Button {...rest} icon={said ? 'check' : 'copy'} busy={busy} label={said || label} onPress={() => void press()}>{said || children}</Button><WrongHere wrong={wrong} /></View>;
}
