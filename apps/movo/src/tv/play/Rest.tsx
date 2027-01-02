import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { letteringReady, lettersOf } from '../stage/letters';
import { clock } from '@/look';
import { pt } from '../stage/pt';
import { Title, W } from '../stage/W';
import { INK, useMoves } from './kit';

/** Somebody paused and has walked away: the film says what it is, as large as a poster. */
export function Rest({ seen, id, title, lettering, part, about, at }: { seen: boolean; id: string; title: string; lettering: boolean; part?: string; about: string; at: number }) {
  const moves = useMoves(), [, draw] = useState(0), of = lettering ? lettersOf(id) : null, by = of ? Math.min(1, 380 / of.ref.width, 120 / of.ref.height) : 0;
  // The same letters as on the title's page, in their own colours
  useEffect(() => { let here = true; if (lettering && !lettersOf(id)) void letteringReady(id).then(() => { if (here) draw((n) => n + 1); }); return () => { here = false; }; }, [id, lettering]);
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute', left: pt(48), bottom: pt(56), width: pt(560), opacity: seen ? 1 : 0, transform: [{ translateY: pt(seen ? 0 : 16) }] }, moves({ opacity: [500, 'ease'], transform: [700, 'glide'] })]}>
      {of !== null ? <Image source={of?.ref} contentFit="contain" contentPosition="bottom left" style={{ width: pt(of ? of.ref.width * by : 380), height: pt(of ? of.ref.height * by : 120) }} /> : <Title size={54} high={56} tight={-0.045} numberOfLines={3}>{title}</Title>}
      {!!part && <W size={20} high={26} weight="700" style={{ marginTop: pt(18) }}>{part}</W>}
      {!!about && <W size={18} high={26} numberOfLines={3} style={{ marginTop: pt(12), color: INK.soft }}>{about}</W>}
      <View><W size={16} high={22} num style={{ marginTop: pt(14), color: '#b6bac3' }}>{`Paused at ${clock(at)}`}</W></View>
    </Animated.View>
  );
}
