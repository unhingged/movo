import { useEffect } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, runOnJS, SlideInDown, SlideOutDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useKeys } from '../kit/keys';
import { FADES } from '../kit/soft';
import { COLOURS, useCalm, useColours, useDark, usePad } from '../look';
import { shutWays } from './go';
import { useFlow } from './flow';
import { Ways } from './Ways';

/** Android draws its own sheets together with the pages, and so under the page that speaks. This one is movo's own and lies over everything. An iPhone and an iPad have theirs: phone/routes/sheet/ways.tsx. */
export function Sheets() {
  const sheet = useFlow((f) => f.sheet);
  if (Platform.OS !== 'android' || !sheet) return null;
  return <Over key={`${sheet.view} ${sheet.alone}`}><Ways view={sheet.view} alone={sheet.alone} /></Over>;
}
function Over({ children }: { children: React.ReactNode }) {
  const c = useColours(), dark = useDark(), pad = usePad(), calm = useCalm(), keys = useKeys(), down = useSharedValue(0), moves = useAnimatedStyle(() => ({ transform: [{ translateY: down.value }] }));
  useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', () => { shutWays(); return true; }); return () => s.remove(); }, []);
  const pull = Gesture.Pan().activeOffsetY(8).onUpdate((e) => { down.value = Math.max(0, e.translationY); }).onEnd((e) => { if (e.translationY > 110 || e.velocityY > 900) runOnJS(shutWays)(); else down.value = withTiming(0, { duration: 200 }); });
  // In the middle of a tablet kit/Sheet.tsx draws all of it
  if (pad) return <Animated.View entering={FadeIn.duration(180).reduceMotion(FADES.reduceMotion)} exiting={FadeOut.duration(140).reduceMotion(FADES.reduceMotion)} style={StyleSheet.absoluteFill}>{children}</Animated.View>;
  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }]}>
      <Animated.View entering={FadeIn.duration(200).reduceMotion(FADES.reduceMotion)} exiting={FadeOut.duration(160).reduceMotion(FADES.reduceMotion)} style={[StyleSheet.absoluteFill, { backgroundColor: c.dim }]}><Pressable accessible={false} importantForAccessibility="no" onPress={shutWays} style={{ flex: 1 }} /></Animated.View>
      <Animated.View entering={calm ? FadeIn.duration(200).reduceMotion(FADES.reduceMotion) : SlideInDown.duration(320)} exiting={calm ? FadeOut.duration(140).reduceMotion(FADES.reduceMotion) : SlideOutDown.duration(220)}>
        <Animated.View style={[{ marginBottom: keys, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden', backgroundColor: COLOURS[dark ? 'darkSheet' : 'light'].ground }, moves]}>
          {children}
          <GestureDetector gesture={pull}><View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 24 }} /></GestureDetector>
        </Animated.View>
      </Animated.View>
    </View>
  );
}
