import { createContext } from 'react';

export type Over = { title: string; past: boolean } | null;
/** Whoever draws the bar over a picture listens here: a tablet's (Pad.tsx) and an Android phone's (Droid.tsx). */
export const Hears = createContext<(over: Over) => void>(() => {});
