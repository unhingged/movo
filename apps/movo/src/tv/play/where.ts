/*
 * Where everything in the player stands. The places and sizes are those of the Apple TV app's own player, measured on a TV, in points of a screen of 960 by 540: half of its lines. `middle`
 * is the middle of the letters or of the thing, from the top of the screen. What only movo has stands where Apple has nothing. No React in here.
 */

/** The edges at both sides. */
export const SIDE = 40, WIDE = 960, HIGH = 540;
/** The small line with the episode, and under it the name of the film. spare: so much earlier the small line ends, because what a round button is called stands at the same height */
export const PART = { middle: 387.5, size: 12.5, line: 16, spare: 24 }, NAME = { middle: 418.5, size: 28.5, line: 36 };
/** The round buttons: each by itself, from the left to the right edge. said: what the chosen one is called, above it, at the height of the small line. frame: so much higher it stands on an Android TV, where a frame goes round the chosen one */
export const TOOL = { size: 33, between: 12, middle: 416.5, icon: 21, grows: 1.136, said: 12.5, frame: 6 };
/** How large the knob at the place of the film is while the line is chosen, compared with the one movo had before. 0: none, as on an Apple TV, where only the mark is white. 0.8: it's back, and the times stand lower, so that it touches neither them nor the words. */
export const KNOB: number = 0;
/** The line of the film, from edge to edge, and the times below it: one under the place where it is, one at the right end. */
export const BAR = { middle: 455.5, high: 7, mark: 1.5, times: KNOB ? 477.5 : 470, size: 12, line: 16 };
/** The words under it. up: where they stand while something is open below them. grows: the white one is so much larger at each side */
export const WORD = { top: 485.5, up: 335.5, high: 33, between: 13, side: 15, size: 14.5, grows: 1.8, scale: 1.025 };
/** So far everything goes up when a word is opened: what it opens stands below the screen until then. */
export const UP = WORD.top - WORD.up;
/** What a word opens: where it stands then, and how high it is. It lies in what goes up with the words, so its own place is that much further down. */
export const OPENS = { top: 390.5, from: 390.5 + UP, panel: 124.5, shelf: 115, round: 20 };
/** What lies in the panel "Info", from its own corner. */
export const INFO = {
  picture: { left: 11, top: 11.25, wide: 181.5, high: 102, round: 10 }, left: 211.5, right: 231,
  title: { middle: 25, size: 15.5, line: 20 }, text: { middle: 47, size: 12.5, line: 15.5, lines: 2 }, facts: { middle: 99.5, size: 12.5, line: 16 },
  /** An episode has two of them, one under the other. side: so far from them everything else ends */ button: { right: 24.5, top: 24, second: 65.5, wide: 182, high: 33, size: 14.5, side: 12 },
};
/** Wide pictures in a row, five of them. What is said about one stands in it, and its last line is so high over the foot of the picture, and so thick. */
export const SHOT = { wide: 160, high: 115, between: 20, foot: 8, line: 16 };
/** A menu stands over its button and ends with it at the right. It is at most so high, and then it goes on further down. */
export const MENU = { wide: 224, high: 204.5, over: 10, round: 24, in: 10, top: 8, head: { size: 11.5, line: 14, over: 5.5, under: 7.25 }, row: { high: 32.5, pad: 6, left: 11.5, sign: 14, words: 34.25, size: 12.5, line: 15.5, says: 11.5, below: 15 } };
/** What comes by itself, and movo's alone: in the corner while the film is on its own, and over the round buttons when they are there. */
export const CORNER = { foot: 40, up: 128 };

/** The left edge of a round button, and the right edge of it and its menu counted from the right. i: from the left, of three */
export const toolLeft = (i: number) => WIDE - SIDE - TOOL.size - (2 - i) * (TOOL.size + TOOL.between);
export const toolRight = (i: number) => SIDE + (2 - i) * (TOOL.size + TOOL.between);
/** The foot of a menu, counted from the foot of the screen. */
export const MENU_FOOT = HIGH - (TOOL.middle - TOOL.size / 2 - MENU.over);

/** About as wide as a time is written: digits of one width, and something thinner between them. Only to keep it on the line, so a point more or less doesn't matter. */
export const broad = (time: string) => [...time].reduce((n, c) => n + (/\d/.test(c) ? 0.635 : c === '-' ? 0.47 : 0.29), 0) * BAR.size;
/** Where the time begins that stands under the place of the film: its middle under the mark, but never over the left edge, nor into the time at the right end. line: how long the line is */
export function under(part: number, now: string, left: string, line = WIDE - 2 * SIDE) {
  const wide = broad(now), last = line - broad(left) - 12 - wide;
  return Math.max(0, Math.min(part * line - wide / 2, last));
}

/** So far up the subtitles go, and how much room they leave at the right. Alone they stand 38.6 over the foot of the screen. */
export const SUBS_FOOT = 38.6;
export function room({ ui, low, skip, menu, card }: { ui: boolean; low: boolean; skip: boolean; /** Which menu is open, from the left */ menu: number | null; card: boolean }) {
  const over = (y: number) => HIGH - y + 9 - SUBS_FOOT;
  return { up: low ? over(WORD.up) : ui ? over(PART.middle - PART.line / 2) : skip ? 48 : 0, left: menu !== null || card ? SIDE : 90, right: menu !== null ? toolRight(menu) + MENU.wide + 24 : card ? 480 : 90 };
}
