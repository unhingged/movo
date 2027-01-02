import { useLayoutEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { initialWindowMetrics, SafeAreaFrameContext, SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaFrame, useSafeAreaInsets, type Metrics } from 'react-native-safe-area-context';

const NONE: Metrics = { frame: { x: 0, y: 0, width: 0, height: 0 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } };

/**
 * Where the camera, the clock and the round corners are, for what lies over all pages. The app's own measure counts from the page.
 * What measures stands beside the film and not around it: on Android it takes every press, and then nothing behind the small window could be used.
 */
export function Edges({ children }: { children: ReactNode }) {
  const [at, setAt] = useState<Metrics>(initialWindowMetrics ?? NONE);
  return (<>
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}><SafeAreaProvider initialMetrics={initialWindowMetrics}><Tell to={setAt} /></SafeAreaProvider></View>
    <SafeAreaFrameContext.Provider value={at.frame}><SafeAreaInsetsContext.Provider value={at.insets}>{children}</SafeAreaInsetsContext.Provider></SafeAreaFrameContext.Provider>
  </>);
}

function Tell({ to }: { to: (at: Metrics) => void }) {
  const frame = useSafeAreaFrame(), insets = useSafeAreaInsets();
  useLayoutEffect(() => to({ frame, insets }), [frame, insets, to]);
  return null;
}
