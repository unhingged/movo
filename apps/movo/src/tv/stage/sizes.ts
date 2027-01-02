/* Every measure of the top of Home, of the menu at the side and of the wide pictures that look in from below. In points of the drawing (960 by 540): half of what a screen of 1920 has. The times are in move.ts. */

export const TOP = {
  /** From the top of the screen to where the first row begins, and from the lower edge of the buttons to that */
  high: 439, below: 52.5,
  /** So wide the words get */
  wide: 320,
  /** Why it is shown, in its frame */
  why: { high: 21, side: 7, round: 7, size: 11.5, line: 15, weight: '600', edge: 1, after: 15 } as const,
  /** The lettering. Without one the name in movo's font: a short, a long and a very long one */
  name: { wide: 220, high: 66, place: 50, fonts: [[38, 40], [30, 32], [24, 27]] as [number, number][] },
  facts: { over: 15, size: 12.5, line: 16, dot: 10, star: 11 },
  text: { over: 10.5, wide: 280, size: 12.5, line: 16, lines: 3, news: 8, /** How white it is where the picture is dark enough (bright.ts) */ ink: 0.56 },
  buttons: { over: 15, high: 33, between: 12, /** The arrow stands nearer while it has no circle, so the gap looks the same */ arrow: -5.5 },
  /** The dots in their strip, in the middle over the first row. on: the one with the clock in it */
  dots: { high: 14, side: 7, between: 6, dot: 4.5, on: 15, thick: 4.5, up: -3, began: 5.5 },
  /** Only for STEPS_BACK in move.ts: while its film plays the name stands so far over the buttons, and is so large */
  film: { over: 13, name: 0.74 },
  /** When the page scrolls, three things go at three speeds. The rows go so far up until the first of them is reached, and the words, the dots and the picture so much further on the same way */
  goes: { rows: 252, words: 56.5, dots: 50, picture: 126 },
};
/** The sign in a round button, and how strong its lines are, as strong as Apple's. next: the arrow is narrow, so it is drawn larger */
export const KNOB = { size: 16, bold: 2.5, next: { size: 22, bold: 2.2 } } as const;
/** The dark on every picture: how much of it, and how far it reaches. */
export const NIGHT = {
  above: { most: 0.4, high: 110 }, left: { most: 0.34, to: 0.46 }, below: [[0, 0.56], [0.3, 0.76], [0.74, 1]] as [number, number][],
  /** The picture comes so much closer while nobody does anything, in so many milliseconds */
  closer: { by: 0.075, long: 16_000 },
};
/** The menu at the side, as large as the one of the Apple TV app. */
export const SIDE_MENU = {
  /** Closed it is a small sign in the corner: an arrow, a round picture of the place and its word. in: from its edge to the circle */
  sign: { left: 25, top: 25, high: 30, in: 2.5, circle: 25, icon: 14, word: 7, right: 13.5, size: 14.5, line: 18, arrow: { left: 17.5, wide: 4, high: 13.5 }, dot: 7 },
  /** Open: everything in it is counted from its own corner. It grows from there: from so much of its size, around this point, and with its lower edge from there */
  left: 17.5, top: 17.5, wide: 170, high: 505, round: 23, from: { size: 0.72, x: 5, y: 27.5, high: 41.4 },
  /** One entry, and from one to the next. head: who is watching. first: the first one under that */
  entry: { left: 5, wide: 160, high: 36, every: 39, head: 4.5, first: 64, icon: 13.5, middle: 17.5, word: 37, right: 10, size: 12.5, line: 17, face: 25, small: 11.5, said: 43.5, count: 17 },
};
/** The wide picture of something that was begun: the picture, and the strip below it with its line. */
export const GO = { wide: 160, high: 115, picture: 90, side: 11, line: 16, foot: 6, /** How white its line is while it isn't chosen. An Apple TV has 0.5, and that is too little on a white picture */ quiet: 0.6, name: { wide: 104, high: 28, foot: 29, fonts: [[17, 18], [14, 16], [12, 14]] as [number, number][] } };
/** The row with the large pictures: three of them fill the screen. Everything in one hangs from its lower edge. */
export const BEST = {
  wide: 280, high: 350, gap: 20, round: 15, /** So much longer the chosen one is */ more: 30,
  /** From its left edge to everything in it, and from its lower edge to the line with the genres */
  side: 20, foot: 17.5, size: 12.5, line: 16,
  name: { wide: 150, high: 40, over: 13, fonts: [[24, 26], [20, 22], [16, 18]] as [number, number][] },
  why: { high: 20.5, side: 8, round: 6, size: 12, line: 15, weight: '500', edge: 0, after: 10.5 } as const,
  /** Dark from below. White words on it have more than 4.5 to 1, also on a white picture */
  below: [[0, 0.58], [0.31, 0.71], [0.47, 0.8], [0.58, 0.9], [0.63, 1]] as [number, number][],
  /** A number on a cover, in a row whose order means something */
  place: { size: 38, line: 42, left: 9, top: 2 },
};
/** The page of a title. Everything at the top hangs from the buttons, and the first row looks in below them. */
export const TITLE = {
  /** There the pictures of the first row begin, and so far over that the buttons end */
  looks: 520, under: 37.5,
  /** One press further down they stand here, under the lettering */
  stop: { series: 143.5, movie: 140 },
  /** The top goes so much further than the rows until then, so the buttons are gone and the lettering has their place */
  more: 0.38,
  /** So wide the words get */
  wide: 335,
  name: { wide: 210, high: 63, place: 50, fonts: [[38, 40], [30, 32], [24, 27]] as [number, number][] },
  /** The line under the name, and the one over the buttons. words: so far their words go on. wide: so far what follows them, up to what stands at the right */
  facts: { over: 11, size: 12.5, line: 16, dot: 10, words: 400, wide: 660, /** The same on a large card, where what stands at the right begins 80 further left. A page that opens out of it keeps this, so its words don't break anew */ card: 580 },
  /** The small signs, as large as Apple's: 11 high, and 6 between them. ink: how white, where the picture is dark enough */
  signs: { letters: 8.5, line: 9, edge: 1, thin: 0.5, round: 2.9, side: 3.5, between: 6, /** A capital letter stands a little over the middle of its line */ down: 0.5, ink: 0.84 },
  text: { over: 10.5, size: 11.5, line: 15, lines: 4, /** How white it is where the picture is dark enough (bright.ts) */ ink: 0.56 },
  state: { over: 9, size: 12.5, line: 16, ink: 0.75, /** What movo says behind the small signs */ before: 4, /** The five frames, beside the buttons */ steps: { before: 26, wide: 335 } },
  buttons: { over: 15.5, high: 33, between: 12 },
  /** What others think of it, at the right, as wide as a wide picture below it */
  scores: { wide: 205, between: 16, /** From them to the names under them */ over: 7 },
  /** The lettering once more, in the middle over the rows */
  middle: { top: 23, wide: 270, high: 50, fonts: [[30, 34], [24, 28], [19, 23]] as [number, number][] },
  /** Dark from below, for the first row and the scores */
  below: [[0, 0.42], [0.34, 0.66], [0.68, 0.84], [0.92, 1]] as [number, number][],
  /** The soft picture under the rows gets dark from here on. How much darker it is as a whole is said by bright.ts */
  soft: { below: [[0, 0.556], [0.85, 1]] as [number, number][] },
};
/** A trailer or an extra on the page of a title: the picture, and below it the same one goes on, very soft, for its words. */
export const CLIP = { wide: 205, high: 138.5, picture: 115.5, side: 8, foot: 4.5 };
/** The story at the end of that page. */
export const STORY = { wide: 280, side: 11, top: 9, lines: 5 };
/** A cover in a row. At rest it is only its picture. The chosen one is 287 by 463 of 1920 by 1080, around the same middle: longer at its bottom, and then larger. In that part stands one line, its middle so far over the edge. */
export const COVER = {
  wide: 130, high: 195, more: 15, grow: 463 / 420, /** So far the name over it goes up */ up: 17,
  size: 10.5, line: 14, foot: 11.1, side: 5,
  below: [[0, 0.6], [0.3, 0.76], [0.62, 0.9], [0.7, 1]] as [number, number][], /** Without a picture its name stands at the bottom, and stays clear */ plain: [[0, 0.92], [0.45, 1]] as [number, number][],
  /** A small sign at the right, when somebody has to answer */
  sign: { size: 22, icon: 12, in: 7 },
};
/** A genre in a row of Home, as large as a cover. The chosen one is 280 by 420 and gets no longer, and the name over it goes up by half of what a cover needs. */
export const GENRE = { grow: 14 / 13, up: 7.5 };
/** A cover in a list whose order means something. It grows like a genre, and its line stands in it all the time: grey, and white while it is chosen. What lies on it comes a little nearer then than the cover itself. */
export const LISTED = { size: 11, line: 14, /** From its lower edge to the middle of the line */ foot: 15, ink: 0.6, /** How much higher everything stands that would be in the way of the line */ over: 19, near: 1.02, below: [[0, 0.6], [0.72, 0.8], [0.8, 0.84], [0.84, 1]] as [number, number][], name: { size: 15, line: 18 } };
/** Between two lines of a wall of covers. */
export const WALL = 27.5;
/** Under the last row of covers, so that it too can come to the middle of the screen. */
export const LAST = 135.5;
/** The line of covers somebody is in: its middle stands in the middle of the screen. */
export const IN_THE_MIDDLE = 270 - COVER.high / 2;
/** The name of a row, and how white it is at least. */
export const ROW = { size: 15.5, line: 19, /** From the name to the pictures */ over: 7, /** From what ends a row to the name of the next one. From one row of covers to the next that makes 516 */ after: 37, ink: 0.5, /** So far a picture as high as it is wide, or higher, grows at its top. The name goes up by that while such a one is chosen right under it */ away: 10 };
/** The top of search, from the left and from the top of the screen. `at` is the middle of each key. The letters have no boxes, only the chosen one is a key. */
export const LETTERS = {
  top: 63.5, words: [28.5, 34], from: 99, sign: { left: 49.5, size: 32.5 }, help: [19, 24],
  under: 19, key: [26.4, 30], letter: 24, line: 30, /** A letter stands so much higher than the middle of its key */ up: 1.5, step: 27, small: [11, 14], digits: [29.5, 19], space: [44.5, 19],
  at: { mic: 54, digits: 90.75, space: 142.75, first: 193.5, delete: 905 },
  /** Over the line, and under it until the name of the first row */ over: 24, after: 25,
} as const;
/** Under the letters: titles somebody opened from here before, as cards, and the genres, six in a line. */
export const SEARCH = { genre: { n: 6, rows: 27.5 }, again: { wide: 280, high: 85, in: 10, cover: [43.5, 65], name: [14.5, 19], line: [11.5, 15], between: 20 } } as const;
/** Nothing is here: what a whole page or a filter says then. */
export const EMPTY = { title: [24, 29], text: [14.5, 19], between: 19.5, wide: 460 } as const;
/** The name of a page that lies over another one: its middle at 44. */
export const HEADED = { size: 19, line: 24, top: 32, after: 18 } as const;
/** Somebody's page: their picture with the words beside it, and under them rows of six covers. All of it goes by together. */
export const PERSON = { face: 125, left: 193.5, top: 60.5, words: 344, name: [28.5, 34], middle: 94, /** What they do stands beside the name, this far from it: below it Apple's text begins right away */ does: [12.5, 16], beside: 10, /** A few lines about them, from this far down, and how wide they are */ about: [12.5, 16], from: 119.25, wide: 417.5, /** Where the first covers begin */ rows: 240.5 } as const;
/** The name of a page on the picture it begins with, where the name of any other page stands. It needs a little dark of its own in the corner: the picture may be white there. */
export const ONTO = { high: 150, dark: { colour: '#04060a', most: 0.26, flat: 0.3, x: 0.1, y: 0.28, rx: 0.42, ry: 0.72 } } as const;
/** The page of a genre: like Home, and its top is higher, because covers follow there and no wide pictures. goes: as in TOP, measured there again. */
export const GENRE_TOP = { high: 480.5, goes: { rows: 334.5, words: 60, dots: 86.5, picture: 125 } };
/** The library: its kinds stand at the left all the time, with the entries of the menu at the side, and the covers fill what is free beside them. */
export const LIBRARY = {
  /** The first entry, and from one to the next. A group begins one step further */
  list: { left: 22.5, top: 81.5, every: 40.5, wide: 200, /** A few words under the last entry */ note: 12 },
  /** Five in a line, from here to the right side of the page */
  from: 220, across: 5, cover: 124, gap: 20, top: 80,
  /** The line with their number stands like the name of a row */
  says: 54,
  /** Nothing is here: two lines in the middle of what is free, and the upper edge of the first one */
  empty: { top: 260.5, wide: 560 },
} as const;
