/** How high a tablet's bar is, under the room that the device keeps for its clock. */
export const HIGH = 72;
/** From the top of the screen to where that bar ends. top: what the device keeps. */
export const padBar = (top: number) => HIGH + Math.max(0, top - 10);
