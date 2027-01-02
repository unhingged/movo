import { Platform, type ViewStyle } from 'react-native';

/** Android answers with a wave from the finger, cut to the shape of what is pressed. An iPhone's glass answers by itself, and a line there gets lighter */
export const waves = (round: number, style?: ViewStyle) => (Platform.OS === 'android' ? { wave: 'rgba(255,255,255,.26)', style: { ...style, borderRadius: round, overflow: 'hidden' as const } } : { style });
/** The least that a finger needs */
export const HIT = Platform.OS === 'android' ? 48 : 44;
/** Lighter under a finger, where there is no wave */
export const lit = (pressed: boolean) => pressed && Platform.OS !== 'android';
