import type { EdgeInsets } from 'react-native-safe-area-context';

export interface Rect { x: number; y: number; w: number; h: number }
export interface Shape {
  /** wide: the picture fills the screen. tall: the device is upright, and everything else is under the picture */
  kind: 'wide' | 'tall';
  /** A tablet, or a window as large as one */
  pad: boolean;
  /** Where the picture stands on the screen */
  picture: Rect;
  /** Where the panel under it stands */
  panel: Rect;
  width: number;
  height: number;
  /** How far the camera and the lines of the device reach in, and on a phone never less than drawn */
  edge: { left: number; right: number; top: number; bottom: number };
}

/** Where the picture stands, from the size of the window. The measures are those of the drawing: prototype/player/new/hand.css, and play-phone.css and pad.css in prototype/demo for what stands under it. */
export function shapeOf(w: number, h: number, i: EdgeInsets, android = false): Shape {
  /* A tablet has no camera in its side, and Android says which side it is on. So the free room of the drawing counts there (sizes.ts) */
  const pad = Math.min(w, h) >= 600, free = pad || android, edge = { left: Math.max(free ? 0 : 60, i.left - 2), right: Math.max(free ? 0 : 32, i.right - (android ? 2 : 30)), top: i.top, bottom: i.bottom };
  // Lying down it always fills the screen from its top, on every device
  if (w >= h) return { kind: 'wide', pad, width: w, height: h, edge, picture: { x: 0, y: 0, w, h }, panel: { x: w, y: 0, w: 0, h } };
  // Upright it starts under the clock, on a tablet at the very top
  const y = pad ? 0 : Math.max(i.top, 20), picture = { x: 0, y, w, h: Math.min((w * 9) / 16, h * 0.5) };
  return { kind: 'tall', pad, width: w, height: h, edge, picture, panel: { x: 0, y: y + picture.h, w, h: h - y - picture.h } };
}
/** The edges of an iPhone after a turn, from those before it: the side with the camera is kept free on both sides while it lies. Without a camera in the screen, and on a tablet, nothing changes. */
export function turned(i: EdgeInsets, lies: boolean): EdgeInsets {
  const camera = Math.max(i.top, i.left, i.right);
  if (camera <= 40) return i;
  return lies ? { top: 0, left: camera, right: camera, bottom: Math.min(i.bottom, 21) } : { top: camera, left: 0, right: 0, bottom: 34 };
}
/** What cards and lines over the picture stand on */
export const GROUND = 'rgba(27,28,32,.97)';
