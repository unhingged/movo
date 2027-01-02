/* The rules for what the side menu stands on. What is drawn from them is in Pane.tsx. */

/** What the menu is made of here: the TV's own glass, a blur where it has none yet, or the solid ground */
export type Made = 'glass' | 'blur' | 'solid';
/** Glass on Apple, solid on Android. Whoever asked their TV for less transparency gets the solid one too */
export const made = (o: { apple: boolean; real: boolean; less: boolean }): Made => !o.apple || o.less ? 'solid' : o.real ? 'glass' : 'blur';

/**
 * The glass alone lets half of a white picture through, and words would be lost on it. So a layer over it holds back what is brighter than `to`, as strongly as `much` says, and leaves everything darker as it is: over most covers nobody sees that it is there.
 */
export const HOLD = { to: 72, much: 0.85 };
/** How white the words are. time: it is small, and on glass it has to be read on the brightest picture too. On the solid ground nothing ever comes through */
export const INK = { rest: 0.74, time: { solid: 0.55, clear: 0.7 } };
/** What the system's glass makes of a grey behind it, measured on an Apple TV: 0 becomes 14, 255 becomes 126. Then the layer that holds back */
export const through = (behind: number) => { const glass = 14 + behind * 0.44; return glass > HOLD.to ? HOLD.to * HOLD.much + glass * (1 - HOLD.much) : glass; };
