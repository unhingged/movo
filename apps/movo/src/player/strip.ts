import { Image } from 'expo-image';
import { useEffect } from 'react';
import { session } from '../api/session';
import type { PlayStrip } from '../api/types';
import { cutAt, sheets } from './cut';

/* The small pictures of a film, for the finger on the bar and for the chapters. movo makes them on sheets, many on one, row by row from the upper left. */

/** The address holds the film's secret, so the sheets only stay in memory, never on the device. */
export const sheetAt = (s: PlayStrip, n: number) => `${s.url.startsWith('http') ? '' : session().base}${s.url}/${n}.jpg`;

/** Loads the sheet of a place, and the ones beside it, before a finger gets there. null: nobody looks yet. */
export function useStrip(s: PlayStrip | null | undefined, at: number | null) {
  const here = s && at !== null ? cutAt(s, at).sheet : null;
  useEffect(() => {
    if (!s || here === null) return;
    const l = [here, here + 1, here - 1].filter((n) => n >= 0 && n < sheets(s)).map((n) => sheetAt(s, n));
    void Image.prefetch(l, { cachePolicy: 'memory' }).catch(() => {});
  // The object is a new one with every answer, the address isn't
  }, [s?.url, here]);
}
