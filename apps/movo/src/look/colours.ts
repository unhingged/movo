/* The same colours as in the web app and the prototype (demo/kit.css). A colour is a state, never decoration: ready, run (on its way), need (somebody has to do something), fail. */
const LIGHT = {
  bg: '#ffffff', ground: '#f3f3f5', card: '#ffffff', raise: '#ffffff',
  label: '#0e0f12', label2: '#50545c', label3: '#878b94', sep: 'rgba(14,15,18,.1)', fill: 'rgba(98,102,114,.13)', fill2: 'rgba(98,102,114,.22)',
  key: '#131418', key2: '#2c2e35', onkey: '#ffffff',
  ready: '#11652f', run: '#0a57b0', need: '#874700', fail: '#b3221a', focus: '#0a5bb8',
  chosen: '#ffffff', glass: 'rgba(250,250,252,.72)', glassEdge: 'rgba(255,255,255,.85)', dim: 'rgba(10,11,14,.34)', on: '#2c9a55',
};
export type Colours = typeof LIGHT;
export type Colour = keyof Colours;

const DARK: Colours = {
  bg: '#000000', ground: '#0b0c0e', card: '#17181b', raise: '#212327',
  label: '#f4f5f7', label2: '#abafb8', label3: '#787d87', sep: 'rgba(255,255,255,.09)', fill: 'rgba(150,156,170,.17)', fill2: 'rgba(150,156,170,.29)',
  key: '#f4f5f7', key2: '#ffffff', onkey: '#111316',
  ready: '#62d38f', run: '#7db8ff', need: '#ffb765', fail: '#ff9185', focus: '#7db8ff',
  chosen: '#5a5e67', glass: 'rgba(34,36,41,.7)', glassEdge: 'rgba(255,255,255,.14)', dim: 'rgba(0,0,0,.56)', on: '#2c9a55',
};
/** A TV is dark in both, because the room is. It has the dark colours of the phone, as in the drawing */
const TV: Colours = { ...DARK, bg: '#0b0c0e', focus: '#ffffff' };
/** Things that lie on top of a dark screen are lighter, so their edge is seen */
const DARK_SHEET: Colours = { ...DARK, ground: '#1b1c20', card: '#27292e', raise: '#27292e' };

export const COLOURS = { light: LIGHT, dark: DARK, darkSheet: DARK_SHEET, tv: TV };

const parts = (c: string): [number, number, number, number] => {
  if (c[0] === '#') return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(1) as [number, number, number, number];
  return c.replace(/[^\d.,]/g, '').split(',').map(Number) as [number, number, number, number];
};
/** mix(c.ready, c.card, .11): eleven parts of the first on the second */
export function mix(a: string, b: string, much: number): string {
  const x = parts(a), y = parts(b), p = x[3] * much, q = y[3] * (1 - much), all = p + q || 1, rgb = [0, 1, 2].map((i) => Math.round((x[i]! * p + y[i]! * q) / all)).join(',');
  return all > 0.999 ? `rgb(${rgb})` : `rgba(${rgb},${all.toFixed(3)})`;
}
/** veil(c.label, .4): the same colour, letting through what is behind it */
export const veil = (c: string, much: number) => { const [r, g, b] = parts(c); return `rgba(${r},${g},${b},${much})`; };

/** The soft edge and the shadow under what lies on a page, as in kit.css: a card, the main button, covers from small to large. A TV has its own light. */
export const LIFT = {
  card: { light: '0 0 0 0.5px rgba(14,15,18,.075), 0 1px 2px rgba(14,15,18,.04), 0 10px 24px -14px rgba(14,15,18,.16)', dark: '0 0 0 0.5px rgba(255,255,255,.06), 0 14px 30px -18px rgba(0,0,0,.8)' },
  main: '0 1px 2px rgba(14,15,18,.24), 0 8px 18px -8px rgba(14,15,18,.5)',
  s: '0 1px 3px rgba(8,9,12,.3)', m: '0 1px 2px rgba(8,9,12,.22), 0 6px 12px -6px rgba(8,9,12,.4)', l: '0 1px 2px rgba(8,9,12,.22), 0 12px 24px -12px rgba(8,9,12,.42)',
} as const;
