import type { PlayScreen, PlayStart } from '../api/types';

/** The file has more light and colour than an ordinary screen shows */
export const bright = (f: Pick<PlayStart, 'facts'>) => f.facts.some(isBright);
export const isBright = (fact: string) => /^(HDR|HLG|Dolby Vision)/.test(fact);

/** How an HDR film gets onto a screen without HDR. made: movo makes a normal picture of it. copied: the picture stays, and this device turns the colours. null: it isn't one, or the screen has HDR */
export type Dim = 'made' | 'copied' | null;
export const dimOf = (f: Pick<PlayStart, 'facts' | 'how'>, screen: Pick<PlayScreen, 'hdr'>): Dim => (screen.hdr.length || !bright(f) ? null : f.how === 'convert' ? 'made' : 'copied');

/**
 * Turning the colours of a 1080p picture is more than many a server does while somebody watches: a real one needed 20 seconds for the first piece and then was slower than the film. At 720p it began
 * after 2.4 seconds and stayed ahead. So where movo has to make one, the app asks once more, for "Small" in choices.ts. Whoever chose a size gets that one.
 * 0.3.0 leaves a picture as large as it is when its weight fits already, so the screen has to say 720 too. That one stays with the film, and another size needs a new start.
 */
export const LIGHT = 4000;
export const lighter = (s: PlayScreen): PlayScreen => ({ ...s, video: s.video.map((v) => (v.codec === 'h264' ? { ...v, height: Math.min(v.height, 720) } : v)) });
export const heavy = (dim: Dim, /** Somebody chose the size, also "As it is" */ chose: boolean) => dim === 'made' && !chose;
/** Subtitles that are pictures are drawn into the film, so movo has to make one that it only copied until then */
export const heavier = (dim: Dim, chose: boolean) => dim === 'copied' && !chose;

/** What this device's player has refused before the first picture, although screen.ts said it could. 1: HDR as it is. 2: turning the colours itself too, so movo has to make a normal picture */
export type Refused = 0 | 1 | 2;
export const refused = (screen: Pick<PlayScreen, 'hdr'>): Refused => (screen.hdr.length ? 1 : 2);
