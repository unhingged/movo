/* The sums behind the covers of the door, without the device, so that they can be tested. The numbers are the drawing's (prototype/demo/door.css and pad.css). */

export const GAP = { phone: 10, pad: 16 };
/** Three on a phone, and more in a wider window, so a cover is never larger than on a phone. */
export const columnsOf = (width: number) => Math.max(3, Math.round(width / 134));
/** So many that none is missing at either end while they move by `far`. */
export const rowsOf = (high: number, one: number, gap: number, far: number) => Math.ceil((high + far + gap) / (one * 1.5 + gap));
/** Which of so many covers hangs there. The same one is never next to itself, and with four or more not even at a corner. */
export const coverAt = (x: number, y: number, of: number) => (x + y * ([3, 2, 4].find((down) => [down - 1, down, down + 1].every((n) => n % of)) ?? 1)) % of;
/** How much of a tablet the covers get: 1.1 parts of 2.1, and the words never less than 400. */
export const sideOf = (width: number) => Math.round(width - Math.max(400, width / 2.1));
/** How strongly the ground lies over the covers behind a step, from the top (0) to where they end (1). They are seen at the edge of the phone, and hardly under words. On a phone that lies down there is less room, and the order stays. */
export const FAINT = (high: number): [at: number, ground: number][] => [[0, 0.65], [Math.min(90 / high, 0.3), 0.75], [Math.min(170 / high, 0.55), 0.92], [0.6, 0.95], [1, 1]];
