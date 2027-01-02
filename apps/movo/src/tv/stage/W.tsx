import { createContext, useContext, useSyncExternalStore } from 'react';
import { AccessibilityInfo, PixelRatio, Platform, Text, useWindowDimensions, type TextProps, type TextStyle } from 'react-native';
import { T } from '@/look';
import { ART, C, ON, pt, type Ink } from './pt';

/** Whether this stands in what is chosen. Then it lies on white, and every colour is another one. */
export const Chosen = createContext(false);
export const useOn = () => useContext(Chosen);
/** What lies on a picture is white, more or less, and the colours of a state are lighter. <OnArt value> around it. */
export const OnArt = createContext(false);
/** The colours for this place: const c = useInk(); c.label2 */
export const useInk = () => { const art = useContext(OnArt); return useContext(Chosen) ? ON : art ? ART : C; };

/* An Apple TV sets its own font tighter the larger it is, and the drawing doesn't. A number for each size, measured on both with the same words */
const TIGHT: [upTo: number, by: number][] = [[13.5, 0.1], [15.5, 0.08], [16.5, -0.02], [17.5, -0.11], [19, -0.14], [99, -0.28]];
const tight = (size: number) => (Platform.OS === 'ios' ? pt(TIGHT.find(([to]) => size <= to)![1]) : pt(-0.1));

/** iOS rounds the height of words up, by a whole point on a TV that isn't sharper. Many lines under each other would sink by that */
const LESS: TextStyle | undefined = Platform.OS === 'ios' && PixelRatio.get() === 1 ? { marginBottom: -1 } : undefined;

/** Whether somebody chose more contrast on their TV. Asked once, and heard from then on. */
let clear = false, asked = false;
const ears = new Set<() => void>(), tell = (is: boolean) => { if (is === clear) return; clear = is; ears.forEach((f) => f()); };
const hear = (f: () => void) => {
  ears.add(f);
  if (!asked) {
    asked = true;
    if (Platform.OS === 'ios') { AccessibilityInfo.addEventListener('darkerSystemColorsChanged', tell); AccessibilityInfo.isDarkerSystemColorsEnabled().then(tell, () => { /* Then as it is drawn */ }); }
    else if (Platform.OS === 'android') { AccessibilityInfo.addEventListener('highTextContrastChanged', tell); AccessibilityInfo.isHighTextContrastEnabled().then(tell, () => { /* The same */ }); }
  }
  return () => { ears.delete(f); };
};
/** Pale words on a picture: whoever chose more contrast on their TV gets them nearly white, and with larger text they are whiter too. */
export function useStrong() { const large = useWindowDimensions().fontScale > 1.05, most = useSyncExternalStore(hear, () => clear), least = most ? 0.89 : large ? 0.75 : 0; return (ink: number) => Math.max(ink, least); }

export interface WProps extends TextProps {
  /** In points of the drawing: its size, and how high a line is */
  size?: number;
  high?: number;
  weight?: '400' | '500' | '600' | '700';
  tone?: Ink;
  center?: boolean;
  /** Set a little wider, for a sentence on a picture. Or by how much, in points of the drawing */
  loose?: boolean | number;
  /** Digits of one width, so a number that counts doesn't jump */
  num?: boolean;
}
/** Words on the TV, in the TV's own font. <W size={11.5} high={15} weight="500" tone="label2">2019</W> */
export function W({ size = 16, high = Math.round(size * 1.36), weight = '400', tone = 'label', center, num, loose, style, ...rest }: WProps) {
  const c = useInk();
  return <Text {...(Platform.OS === 'android' ? { textBreakStrategy: 'simple' as const } : {})} {...rest} maxFontSizeMultiplier={1.3} style={[LESS, { fontSize: pt(size), lineHeight: pt(high), fontWeight: weight, letterSpacing: tight(size) + (loose ? pt(loose === true ? 0.15 : loose) : 0), color: c[tone] }, center && { textAlign: 'center' }, num && { fontVariant: ['tabular-nums'] }, style]} />;
}

/** Android cuts letters off where their line ends, and these lines are too low for a g or a y */
const WHOLE: TextStyle | undefined = Platform.OS === 'android' ? { overflow: 'visible' } : undefined;
/** A title in movo's own wide font. */
export function Title({ size, high, tight: by = -0.036, tone = 'label', slim, style, ...rest }: Omit<WProps, 'weight' | 'num'> & { size: number; high: number; tight?: number; /** Less wide and less strong, for a small one or a number */ slim?: boolean }) {
  const c = useInk();
  return <T kind={slim ? 'name' : 'big'} maxFontSizeMultiplier={1.2} {...rest} style={[{ fontSize: pt(size), lineHeight: pt(high), letterSpacing: pt(size) * by, color: c[tone] } as TextStyle, WHOLE, slim && { fontFamily: 'MovoSans-SemiBold' }, style]} />;
}
