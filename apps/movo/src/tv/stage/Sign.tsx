import { memo } from 'react';
import { SvgXml } from 'react-native-svg';
import { ICONS } from '@/look/icons';
import { pt, type Ink } from './pt';
import { useInk } from './W';

/** Some that only the TV needs, and one that look/Icon.tsx has for itself. */
const OWN = { /** Sound */ wave: '<path d="M3 10.5v3M7.5 7v10M12 3.5v17M16.5 8v8M21 10.5v3"/>', /** A tick that is on: a full circle with the tick cut out */ ticked: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21zM6.65 13.35L9.65 16.35A1.2 1.2 0 0 0 11.35 16.35L17.55 10.15A1.2 1.2 0 0 0 15.85 8.45L10.50 13.80L8.35 11.65A1.2 1.2 0 0 0 6.65 13.35z"/>', upward: '<path d="M1.5 15.5 12 9l10.5 6.5"/>', start: '<path d="M19 5.5v13l-9.5-6.5z"/><path d="M5.5 5v14"/>', backspace: '<path d="M21 5H9L3 12l6 7h12z"/><path d="m12 9.5 5 5m0-5-5 5"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>' } as const;
/** The server names a few that have another name here. */
const ALL: Record<string, string> = { ...ICONS, ...OWN, subtitles: ICONS.captions };
export type SignName = keyof typeof ICONS | keyof typeof OWN;

/** An icon in the size and with the lines of the drawing. solid: filled. faint: a little filled, as in the sign of the menu. The words next to it say what it is. */
export const Sign = memo(function Sign({ name, size, tone = 'label', color, bold = 2, solid, faint }: { name: SignName; size: number; tone?: Ink; color?: string; bold?: number; solid?: boolean; faint?: boolean }) {
  const c = useInk(), s = pt(size);
  return <SvgXml accessible={false} importantForAccessibility="no" xml={`<svg viewBox="0 0 24 24" fill="${solid || faint ? 'currentColor' : 'none'}" fill-opacity="${faint ? 0.24 : 1}" stroke="currentColor" stroke-width="${bold}" stroke-linecap="round" stroke-linejoin="round">${ALL[name] ?? ICONS.info}</svg>`} width={s} height={s} color={color ?? c[tone]} />;
});
