import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import { OVER_DIM, OVER_TIME } from '@/kit';

/** What darkens the film while buttons lie on it: even over the whole picture for the glass, and darker where words have none under them. It lies between the film and its subtitles (Player). */
export function Shade({ on, tall, low }: { on: boolean; /** Upright the picture is small */ tall: boolean; /** Something stands at the bottom, over the picture */ low: boolean }) {
  const fade = (seen: boolean) => ({ opacity: seen ? 1 : 0, transitionProperty: 'opacity', transitionDuration: OVER_TIME }) as const;
  return <>
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: OVER_DIM }, fade(on)]}>
      {tall ? <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,.42)', 'rgba(0,0,0,.62)']} locations={[0, 0.56, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 100 }} />
        : <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,.1)', 'rgba(0,0,0,.34)', 'rgba(0,0,0,.46)', 'rgba(0,0,0,.6)']} locations={[0, 0.14, 0.35, 0.56, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 234 }} />}
    </Animated.View>
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, fade(on && low)]}><LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,.36)', 'rgba(0,0,0,.6)', 'rgba(0,0,0,.72)']} locations={[0, 0.22, 0.42, 1]} style={{ flex: 1 }} /></Animated.View>
  </>;
}
