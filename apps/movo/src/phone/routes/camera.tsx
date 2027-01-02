import { CameraView } from 'expo-camera';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { read } from '@/api/address';
import { isMovo } from '@/api/door';
import { goTo } from '@/api/move';
import { keepTvLink } from '@/api/tv-link';
import { Button } from '@/kit';
import { haptic, Icon, InTheDark, T, useCalm, useWide } from '@/look';
import { useDoor, type Kind } from '../door/parts';

/** The camera reads an invite, or the picture that movo shows in a browser. It only opens with permission (door/allow.tsx). */
export default function Scan() {
  const { kind = 'sign' } = useLocalSearchParams<{ kind?: Kind }>(), router = useRouter(), { to, hello } = useDoor(), { top, bottom } = useSafeAreaInsets(), [say, setSay] = useState<string>(), [got, setGot] = useState(false), busy = useRef(false), wide = useWide();
  const seen = async (text: string) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const place = read(text);
      if (!(await isMovo(place.base))) throw new Error();
      haptic.done(); setSay('Got it'); setGot(true); await goTo(place.base);
      setTimeout(() => {
        router.back();
        if (place.tv) keepTvLink({ code: place.tv, base: place.base }); // The picture on a TV: sign in first, then the TV
        if (place.invite) hello(place.invite); else to('sign-in');
      }, 650);
    } catch { setSay("movo is not behind this code, or it can't be reached from here."); setTimeout(() => { busy.current = false; }, 1500); }
  };
  return (
    <InTheDark>
      <View style={{ flex: 1, backgroundColor: '#0b0c0e' }}>
        <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => void seen(data)} />
        <LinearGradient pointerEvents="none" colors={['rgba(11,12,14,.72)', 'rgba(11,12,14,0)', 'rgba(11,12,14,0)', 'rgba(11,12,14,.72)']} locations={[0, 0.3, 0.72, 1]} style={StyleSheet.absoluteFill} />
        <View style={{ flex: 1, justifyContent: 'space-between', alignItems: 'center', paddingTop: top + 62, paddingBottom: bottom + 22, paddingHorizontal: 28 }}>
          <T kind="head" center accessibilityLiveRegion="polite" style={{ color: '#fff', lineHeight: 26, fontWeight: '600', maxWidth: wide ? 480 : 320 }}>{say ?? (kind === 'sign' ? 'Point the camera at the code on the computer' : 'Point the camera at the code in your invite')}</T>
          <Lens got={got} />
          <Button big style={{ alignSelf: 'center' }} onPress={() => { router.back(); to('type', kind); }}>Type it instead</Button>
        </View>
        <View style={{ position: 'absolute', top: top > 40 ? top - 8 : top + 8, left: 16 }}><Button round icon="close" label="Close the camera" onPress={() => router.back()} /></View>
      </View>
    </InTheDark>
  );
}

const SIDE = 262, ARM = 70, THICK = 4, ROUND = 40, GREEN = '#62d38f';
/** Four corners around the code. They close in and turn green when it was read. */
function Lens({ got }: { got: boolean }) {
  const at = useRef(new Animated.Value(0)).current, calm = useCalm(), ink = got ? GREEN : '#fff';
  useEffect(() => { if (got) Animated.spring(at, { toValue: 1, speed: 18, bounciness: 8, useNativeDriver: true }).start(); }, [got]);
  return (
    <View pointerEvents="none" style={{ width: SIDE, height: SIDE, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ position: 'absolute', inset: 0, transform: calm ? [] : [{ scale: at.interpolate({ inputRange: [0, 1], outputRange: [1, 0.86] }) }] }}>
        {(['top', 'bottom'] as const).flatMap((y) => (['left', 'right'] as const).map((x) => (
          // The corner of a whole frame, and the rest of that frame cut off
          <View key={y + x} style={{ position: 'absolute', [y]: 0, [x]: 0, width: ARM, height: ARM, overflow: 'hidden' }}><View style={{ position: 'absolute', [y]: 0, [x]: 0, width: SIDE, height: SIDE, borderRadius: ROUND, borderWidth: THICK, borderColor: ink }} /></View>
        )))}
      </Animated.View>
      <Animated.View style={{ width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: GREEN, opacity: at, transform: [{ scale: at.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}><Icon name="check" size={34} color="#0b0c0e" bold={3} /></Animated.View>
    </View>
  );
}
