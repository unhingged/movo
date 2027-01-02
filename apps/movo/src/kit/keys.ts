import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/** How much of the screen the keyboard takes on an Android phone, without the keys under it. There a page and its bar stay as high as they are, and the keyboard lies over them. */
export function useKeys(): number {
  const [high, setHigh] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const on = Keyboard.addListener('keyboardDidShow', (e) => setHigh(e.endCoordinates.height)), off = Keyboard.addListener('keyboardDidHide', () => setHigh(0));
    return () => { on.remove(); off.remove(); };
  }, []);
  return high;
}
