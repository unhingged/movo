/** Longer than a thumb presses a key. */
export const PRESS = 250;
/**
 * Whether the focus may just have been moved by a key that is still down. after: how long after something opened the app wants to give the focus. moved: how long ago the focus moved.
 * At the very beginning it is always the TV itself, which puts the focus anywhere, and that has to be set right at once.
 */
export const unsure = (after: number, moved: number) => after >= PRESS && moved < PRESS;
