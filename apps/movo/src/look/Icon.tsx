import { memo } from 'react';
import { PixelRatio } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { DEVICE } from '../api/device';
import type { Colour } from './colours';
import { ICONS, type IconName as Lucide } from './icons';
import { SIZE } from './size';
import { useColours } from './theme';

/** A few that Lucide doesn't have, or has differently: they are drawn for the player. */
const OWN = {
  ok: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  first: '<path d="M4 5.5v13"/><path d="M9 12l10-6.5v13z" fill="currentColor"/>',
  start: '<path d="M19 5.5v13l-9.5-6.5z"/><path d="M5.5 5v14"/>',
  /* Sending something: as an iPhone draws it, and as Android does */
  sendup: '<path d="M12 15V3.6"/><path d="M8.2 7 12 3.2 15.8 7"/><path d="M8 10.5H6.2A1.7 1.7 0 0 0 4.500 12.200V19A1.700 1.700 0 0 0 6.200 20.700H17.800A1.700 1.700 0 0 0 19.500 19V12.200A1.700 1.700 0 0 0 17.800 10.500H16"/>',
  pass: '<circle cx="17.500" cy="5" r="2.600"/><circle cx="6.500" cy="12" r="2.600"/><circle cx="17.500" cy="19" r="2.600"/><path d="m8.800 10.700 6.400-4.400M8.800 13.300l6.400 4.400"/>',
  skip: '<path d="M20 5.5v13"/><path d="M15 12 5 5.5v13z"/>',
  small: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><rect x="12" y="11.5" width="6.5" height="5" rx="1" fill="currentColor"/>',
  across: '<path d="M4 9V7a3 3 0 0 1 3-3h2M20 15v2a3 3 0 0 1-3 3h-2"/><path d="m6.5 1.8 2.8 2.2-2.8 2.2M17.5 17.8 14.7 20l2.8 2.2"/><rect x="5.5" y="8.5" width="13" height="7" rx="2"/>',
  wave: '<path d="M3 10.5v3M7.5 7v10M12 3.5v17M16.5 8v8M21 10.5v3"/>',
  sound: '<path d="M11 5 6.5 9H3v6h3.5L11 19z"/><path d="M15 9a4.2 4.2 0 0 1 0 6M17.8 6a8.4 8.4 0 0 1 0 12"/>',
  mute: '<path d="M11 5 6.5 9H3v6h3.5L11 19z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  full: '<path d="M8.5 3.5h-5v5M15.5 3.5h5v5M8.5 20.5h-5v-5M15.5 20.5h5v-5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M2.5 12h2M19.5 12h2M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  unlock: '<rect x="5" y="11" width="14" height="9.5" rx="2.5"/><path d="M8 11V7.5a4 4 0 0 1 7.7-1.5"/>',
  tablet: '<rect width="16" height="20" x="4" y="2" rx="2.5"/><path d="M12 18h.01"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  power: '<path d="M12 3.5v8M6.6 7a7.5 7.5 0 1 0 10.8 0"/>',
  backspace: '<path d="M10 5 3.5 11.5 10 18M4 11.5h10.5a6 6 0 0 1 6 6V19"/>',
  space: '<path d="M4 10v5h16v-5"/>',
} as const;
/** As the TV's drawing has them: a smaller triangle, and the ones with a line beside them aren't filled. */
const FAR = {
  play: '<path d="M6.5 4.6c0-1 1-1.6 1.9-1.1l12 7.4c.8.5.8 1.7 0 2.2l-12 7.4c-.9.5-1.9-.1-1.9-1.1z" stroke="none"/>',
  first: '<path d="M4 5.5v13"/><path d="M9 12l10-6.5v13z"/>',
  captions: '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M6.5 11h5M14.5 11h3M6.5 15h3M12.5 15h5"/>',
} as const;
const ALL: Record<string, string> = { ...ICONS, ...OWN, ...(DEVICE.tv ? FAR : {}) };
export type IconName = Lucide | keyof typeof OWN;

export interface IconProps { name: IconName; size?: number; tone?: Colour; /** A colour of its own, for something that lies on a picture */ color?: string; /** How thick the lines are, 2 by itself */ bold?: number; /** Grows with the text it stands next to */ grows?: boolean; /** Filled, as the play sign on a still and in the player. On a TV it always is, and so is a star */ solid?: boolean }

/** Icons say nothing to a screen reader. The button or the row around them does. */
export const Icon = memo(function Icon({ name, size = SIZE.icon, tone = 'label', color, bold = DEVICE.tv ? 2.1 : 2, grows, solid }: IconProps) {
  const c = useColours(), s = grows ? size * Math.min(2, PixelRatio.getFontScale()) : size;
  return <SvgXml accessible={false} importantForAccessibility="no" xml={`<svg viewBox="0 0 24 24" fill="${solid || name === 'star' || (DEVICE.tv && name === 'play') ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${bold}" stroke-linecap="round" stroke-linejoin="round">${ALL[name]}</svg>`} width={s} height={s} color={color ?? c[tone]} />;
});
