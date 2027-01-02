/** The most a cover is wide on a phone */
const MOST = 124;
/**
 * How wide a cover on a shelf is on a phone: three stand there whole, and nearly a third of the fourth looks in and says that the row goes on. On the widest iPhone that is 116 with 36 looking in, as in Apple's TV app.
 * On a very narrow screen two stand whole, or nobody could read the name under one. side: from the edge of the screen to the first one.
 */
export const across = (width: number, side = 20, gap = 12) => { const n = width < 350 ? 2 : 3; return Math.min(MOST, Math.round((width - side - n * gap) / (n + 0.31))); };
