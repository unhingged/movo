import { isValidElement, useState, type ReactNode } from 'react';
import { PixelRatio, Platform, StyleSheet, Text, useWindowDimensions, type TextProps, type TextStyle } from 'react-native';
import { DEVICE } from '../api/device';
import type { Colour } from './colours';
import { grown } from './grown';
import { px } from './size';
import { useColours } from './theme';
import { brokenWord, longWords } from './whole';

const HEAVY = 'MovoSans-Heavy', BOLD = 'MovoSans-Bold', SEMI = 'MovoSans-SemiBold', PLAIN = 'MovoSans-Regular';
type Kind = 'big' | 'title' | 'name' | 'head' | 'body' | 'strong' | 'small' | 'smallStrong' | 'tiny' | 'tinyStrong';
const line = (fontSize: number, lineHeight: number, more: TextStyle = {}): TextStyle => ({ fontSize, lineHeight, ...more });

/* On a phone the device's own font, as everywhere on it, and movo's for titles. */
const HAND: Record<Kind, TextStyle> = {
  big: line(34, 41, { fontFamily: HEAVY, letterSpacing: -1.1 }),
  title: line(30, 35, { fontFamily: HEAVY, letterSpacing: -0.9 }),
  name: line(22, 27, { fontFamily: BOLD, letterSpacing: -0.5 }),
  head: line(20, 25, { fontWeight: '700', letterSpacing: -0.36 }),
  body: line(17, 22, { letterSpacing: -0.4 }),
  strong: line(17, 22, { fontWeight: '600', letterSpacing: -0.4 }),
  small: line(15, 20, { letterSpacing: -0.4 }),
  smallStrong: line(15, 20, { fontWeight: '600', letterSpacing: -0.4 }),
  tiny: line(13, 18, { letterSpacing: -0.4 }),
  tinyStrong: line(13, 18, { fontWeight: '600', letterSpacing: -0.4 }),
};
/* On a TV movo's font for everything. 29 is what Apple asks for, and nothing is under 23 */
const tv = (size: number, high: number, fontFamily: string, tight = 0): TextStyle => ({ fontSize: px(size), lineHeight: px(high), fontFamily, letterSpacing: px(size) * tight });
const FAR: Record<Kind, TextStyle> = {
  big: tv(76, 82, HEAVY, -0.032), title: tv(57, 64, HEAVY, -0.03), name: tv(40, 48, BOLD, -0.024), head: tv(34, 42, BOLD, -0.02),
  body: tv(29, 38, PLAIN, -0.008), strong: tv(29, 38, SEMI, -0.008), small: tv(25, 33, PLAIN), smallStrong: tv(25, 33, SEMI), tiny: tv(23, 30, PLAIN), tinyStrong: tv(23, 30, SEMI),
};
export const TEXT = DEVICE.tv ? FAR : HAND;

/** How far text may grow with the size that people set on their device. Only what is large already stops earlier. */
const MOST: Partial<Record<Kind, number>> = { big: 1.7, title: 1.7, name: 2 };

/** movo's font is 1.41 as high as its size. When a line is lower than that, Apple's devices take what is missing from the top only: the letters stand too high and lose their accents. A browser takes it from both sides, and so does Android. So the box gets its full height, and the margins give it back. most: how far this text may grow with the size that people set. */
function sink(kind: Kind, style: TProps['style'], most?: number | null) {
  const all = { ...TEXT[kind], ...StyleSheet.flatten(style) }, grows = DEVICE.tv ? 1 : Math.min(PixelRatio.getFontScale(), most || 9), y = !all.fontFamily?.startsWith('MovoSans') ? 0 : (((all.fontSize ?? 0) * 1.41 - (all.lineHeight ?? 0)) / 2) * grows, n = (...of: unknown[]) => of.find((v) => typeof v === 'number') as number | undefined ?? 0;
  return y > 0.4 ? { paddingTop: n(all.paddingTop, all.paddingVertical, all.padding) + 2 * y, marginTop: n(all.marginTop, all.marginVertical, all.margin) - y, marginBottom: n(all.marginBottom, all.marginVertical, all.margin) - y } : null;
}

const DROID = Platform.OS === 'android' && !DEVICE.tv;
const CURVED = DROID && Number(Platform.Version) >= 34;
/** Android holds back only the size of the letters. The height of the line and the room between letters grow on without limit, so a number sat too low in its circle, and the letters of a title touched. most: how far this text may grow. */
function even(kind: Kind, style: TProps['style'], most?: number | null): Partial<TextProps> | null {
  const scale = PixelRatio.getFontScale(); if (scale <= 1) return null;
  const { fontSize = 17, lineHeight, letterSpacing = 0 } = { ...TEXT[kind], ...StyleSheet.flatten(style) }, by = grown(fontSize, scale, CURVED), m = most || Infinity;
  return m < by ? { allowFontScaling: false, style: { fontSize: fontSize * m, lineHeight: lineHeight && lineHeight * m, letterSpacing: letterSpacing * m } } : { style: { letterSpacing: (letterSpacing * by) / scale } };
}

export interface TProps extends TextProps { kind?: Kind; tone?: Colour; center?: boolean; /** Digits of one width, so a number that counts doesn't jump */ num?: boolean }

/** In movo's font, digits of one width come with a crossed-out zero and a 1 on a foot. The drawings have neither, so there they stay as they are */
const own = (kind: Kind, style: TProps['style']) => !!(StyleSheet.flatten(style)?.fontFamily ?? TEXT[kind].fontFamily)?.startsWith('MovoSans');

/** All text in the apps. <T kind="small" tone="label2">2 seasons</T>. Headings are read out as headings. */
export function T(props: TProps) {
  const words = !DEVICE.tv && PixelRatio.getFontScale() >= 1.5 && props.allowFontScaling !== false && !props.adjustsFontSizeToFit ? longWords(said(props.children)) : '';
  return words ? <Whole {...props} words={words} /> : <Plain {...props} />;
}

const said = (x: ReactNode): string => (typeof x === 'string' || typeof x === 'number' ? String(x) : Array.isArray(x) ? x.map(said).join('') : isValidElement<{ children?: ReactNode }>(x) ? said(x.props.children) : '');

/**
 * With very large text a long word can be wider than its line, and the device breaks it anywhere: "Downloadi" and "ng". So this looks at the lines that came out, and makes the text a tenth smaller
 * as long as one of them ends inside a word, down to 0.6 of its size and never below the normal one. It stays that way while the words and the window do, also when a number in it counts up.
 */
function Whole({ words, onTextLayout, ...p }: TProps & { words: string }) {
  const { width, fontScale } = useWindowDimensions(), full = Math.min(DROID ? grown(StyleSheet.flatten(p.style)?.fontSize ?? TEXT[p.kind ?? 'body'].fontSize ?? 17, fontScale, CURVED) : fontScale, (p.maxFontSizeMultiplier ?? MOST[p.kind ?? 'body']) || Infinity), of = `${words} ${width} ${full}`, least = Math.max(0.6, 1 / full);
  const [made, setMade] = useState({ of, by: 1 }), by = made.of === of ? made.by : 1;
  return <Plain {...p} {...(by < 1 && { maxFontSizeMultiplier: full * by })} onTextLayout={(e) => {
    onTextLayout?.(e);
    if (by > least && brokenWord(e.nativeEvent.lines.map((l) => l.text))) setMade({ of, by: Math.max(least, by - 0.1) });
  }} />;
}

function Plain({ kind = 'body', tone = 'label', center, num, style, ...rest }: TProps) {
  const c = useColours(), most = rest.maxFontSizeMultiplier ?? MOST[kind], fit = DROID && rest.allowFontScaling !== false ? even(kind, style, most) : null;
  return (
    <Text
      accessibilityRole={kind === 'big' || kind === 'title' || kind === 'head' ? 'header' : undefined}
      maxFontSizeMultiplier={MOST[kind]}
      {...(Platform.OS === 'android' ? { textBreakStrategy: DEVICE.tv ? ('simple' as const) : /* As drawn: a line is filled before the next begins */ ('highQuality' as const) } : { lineBreakStrategyIOS: 'standard' as const })}
      {...rest}
      {...(fit?.allowFontScaling === false && { allowFontScaling: false })}
      style={[TEXT[kind], { color: c[tone] }, center && { textAlign: 'center' }, num && !own(kind, style) && { fontVariant: ['tabular-nums'] }, style, fit?.style, Platform.OS === 'ios' && sink(kind, style, rest.allowFontScaling === false ? 1 : most)]}
    />
  );
}

/** Letters that are all as wide, where the drawing has them as large as the text. */
export const FIXED = Platform.OS === 'ios' ? 'Menlo' : 'monospace';
/** Letters that are all as wide, for a path or the name of a file. */
export const MONO = { fontFamily: Platform.OS === 'ios' ? 'ui-monospace' : 'monospace', letterSpacing: 0 } as const;
