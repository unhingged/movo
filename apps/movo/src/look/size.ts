import { Dimensions, Platform } from 'react-native';
import { DEVICE } from '../api/device';

/**
 * The drawings of the TV are 1920 wide. An Apple TV has just as many points, an Android TV has 960, so there everything is half as large.
 * px(84) is 84 of the drawing. On phones and tablets it changes nothing.
 */
const by = DEVICE.tv ? Dimensions.get('window').width / 1920 : 1;
export const px = (n: number) => Math.round(n * by * 100) / 100;
const pick = (hand: number, tv: number) => (DEVICE.tv ? px(tv) : hand);

/** The iPhone and the iPad. Android keeps the corners it has, and each TV has its own */
const APPLE = Platform.OS === 'ios' && !DEVICE.tv;
/**
 * How round something is on the iPhone and the iPad, measured in Apple's own apps. or: what it is everywhere else.
 * by: how far it lies outside of that (+) or inside of it (-), so both corners have one middle: a cover 10 inside its card is cover(or) in cover(or, 10).
 */
const corner = (apple: number) => (or: number, by = 0) => (APPLE ? apple + by : or);
export const CORNER = {
  cover: corner(12), /** A picture that is wider than it is high */ wide: corner(14),
  /** A card and a group. A field too: with one line that makes its ends fully round, with several it is a card */
  card: corner(26),
  /** A sign on a small square, like the ones in Settings */
  sign: (side: number, or: number) => (APPLE ? side * 0.26 : or),
};

/** Measures that both kinds of screen have. Everything else stands where it is used. */
export const SIZE = {
  /** From the edge of the screen to the text. On a TV nothing stands nearer than 80, and 60 at the top and the bottom */
  edge: pick(16, 104), edgeTop: pick(16, 60),
  gap: pick(12, 40),
  /** The smallest thing a finger may have to hit */
  hit: 44,
  button: pick(44, 84), buttonBig: pick(50, 84), row: pick(60, 92),
  card: pick(26, 28), box: pick(15, 20), poster: CORNER.cover(pick(10, 16)),
  icon: pick(20, 34), iconSmall: pick(15, 27),
  /** A poster on a shelf of a TV. Everywhere else useCover() says it, from the width of the screen */
  shelf: pick(124, 236),
};
