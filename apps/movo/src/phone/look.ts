import type { ComponentProps } from 'react';
import type { Stack } from 'expo-router';
import { Platform } from 'react-native';
import { COLOURS, useColours, useDark, usePad } from '../look';
import { useClockWhite } from './parts/clock';

type Options = Exclude<NonNullable<ComponentProps<typeof Stack>['screenOptions']>, (...a: never[]) => unknown>;

/** The bar at the top of every screen: the device's own, with movo's font in the large title. On an iPhone its buttons are glass by themselves. */
export function useBar(): Options {
  const c = useColours();
  return {
    headerTintColor: c.label, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal', contentStyle: { backgroundColor: c.ground },
    headerLargeTitleStyle: { fontFamily: 'MovoSans-Heavy', fontSize: 34, color: c.label }, headerTitleStyle: { color: c.label, ...(Platform.OS === 'ios' ? { fontWeight: '600', fontSize: 17 } : { fontFamily: 'MovoSans-Bold', fontSize: 22 }) },
    ...(Platform.OS === 'ios' ? { headerTransparent: true, /* As drawn: what scrolls under the bar fades. By itself the iPhone cuts it off at a line */ scrollEdgeEffects: { top: 'soft' as const } } : { headerStyle: { backgroundColor: c.ground } }),
  };
}

/** A sheet from the bottom, as high as what is in it. sheet(true) begins at half and can be pulled up, for long lists. */
export function useSheet(): (tall?: boolean) => Options {
  const dark = useDark(), pad = usePad(), white = useClockWhite();
  // On a tablet it stands in the middle, 480 wide, and kit/Sheet.tsx draws it
  if (pad) return () => ({ presentation: 'transparentModal', headerShown: false, animation: 'fade', contentStyle: { backgroundColor: 'transparent' } });
  return (tall) => ({ presentation: 'formSheet', headerShown: false, sheetGrabberVisible: true, sheetAllowedDetents: tall ? [0.55, 1] : 'fitToContents', contentStyle: { backgroundColor: COLOURS[dark ? 'darkSheet' : 'light'].ground }, ...(Platform.OS === 'android' ? { sheetCornerRadius: 28, statusBarStyle: dark || white ? 'light' as const : 'dark' as const } : {}) });
}
/** A larger line in the letters of the text, not of the titles: an amount, an address, how it is. */
export const PLAIN = { fontFamily: 'System', fontWeight: '700', letterSpacing: -0.4 } as const;
