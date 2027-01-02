import { Platform } from 'react-native';
import { px } from '@/look';

/* The TV after prototype/tv.html: that drawing is 960 by 540 points on a TV of 1920 by 1080. So pt(24) is 24 of the drawing. */
export const pt = (n: number) => px(2 * n);
/** The whole screen */
export const HIGH = 540, WIDE = 960;
/** How round things are: a cover, a wide picture, a card. In points of the drawing */
export const ROUND = { cover: 10, wide: 10, card: 10 };
/** From the side of the screen to what stands on it */
export const SIDE = pt(40);

/** The colours of prototype/tv/tv.css. */
export const C = {
  ground: '#0b0c0e', card: '#17181b', raise: '#212327', label: '#f4f5f7', label2: '#b6bac3', label3: '#858a94', sep: 'rgba(255,255,255,.09)', fill: 'rgba(150,156,170,.17)', fill2: 'rgba(150,156,170,.29)',
  ready: '#62d38f', run: '#7db8ff', need: '#ffb765', fail: '#ff9185', white: '#ffffff',
};
export type Ink = keyof typeof C;
/** The same names on a picture. */
export const ART: typeof C = { ...C, label: '#ffffff', label2: 'rgba(255,255,255,.88)', label3: 'rgba(255,255,255,.6)', card: 'rgba(255,255,255,.14)', sep: 'rgba(255,255,255,.2)', fill: 'rgba(255,255,255,.2)', fill2: 'rgba(255,255,255,.3)', ready: '#6fdc9b', run: '#9ac8ff', need: '#ffc27c', fail: '#ffa69c' };
/** The same names on the one that is chosen, which is white. */
export const ON: typeof C = {
  ground: '#ffffff', card: '#ffffff', raise: '#ffffff', label: '#111316', label2: '#3d4149', label3: '#565b65', sep: 'rgba(14,15,18,.1)', fill: 'rgba(14,15,18,.1)', fill2: 'rgba(14,15,18,.2)',
  ready: '#11652f', run: '#0a57b0', need: '#874700', fail: '#b3221a', white: '#111316',
};
/** What a sheet and a question are made of. */
export const SHEET = { ground: '#1b1c20', card: '#27292e' };

/** The dark line and the white one around what is chosen, and the shadow under it. */
export const RIM = `0 0 0 ${pt(3)}px #0b0c0e, 0 0 0 ${pt(6)}px #fff, 0 ${pt(22)}px ${pt(40)}px ${pt(-12)}px rgba(0,0,0,.75)`;
/** The soft edge of a card that lies on the page. */
export const EDGE = `0 0 0 ${pt(0.5)}px rgba(255,255,255,.06), 0 ${pt(14)}px ${pt(30)}px ${pt(-18)}px rgba(0,0,0,.8)`;
/** What the rows of Home lie on, under the picture. */
export const UNDER = '#292929';
/** A button while it isn't chosen: dark, with the picture still in it and hardly an edge, as an Apple TV has them, and a calm grey on an Android TV. No glass. */
export const DIM = Platform.OS === 'android' ? '#26282d' : 'rgba(0,0,0,.5)', HEM = Platform.OS === 'android' ? undefined : `inset 0 0 0 ${pt(0.5)}px rgba(255,255,255,.125)`;
/** Light from above on a button. */
export const INSET = `inset 0 ${pt(0.5)}px 0 rgba(255,255,255,.1)`;
