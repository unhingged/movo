import type { Colours, Tone } from '../look';

/** The colour of a state. Nothing special is the colour of the small text. */
export const toneOf = (c: Colours, tone?: Tone) => (!tone || tone === 'off' ? c.label2 : c[tone]);
