import { useEffect } from 'react';
import type { PlayStrip } from '../../api/types';
import { clamp } from './words';

/* The small pictures of a film. movo makes them on sheets, many on one, row by row from the upper left. */
const sheetAt = (s: PlayStrip, seconds: number) => {
  const n = clamp(Math.round(seconds / s.every), 0, s.count - 1), each = s.across * s.down, on = n % each;
  return { sheet: Math.floor(n / each), column: on % s.across, row: Math.floor(on / s.across) };
};

/** What the film shows at this second. */
export function Cut({ of: s, at }: { of: PlayStrip; at: number }) {
  const { sheet, column, row } = sheetAt(s, at);
  return <img src={`${s.url}/${sheet}.jpg`} alt="" draggable={false} style={{ inset: 'auto', left: 0, top: 0, width: `${s.across * 100}%`, height: `${s.down * 100}%`, maxWidth: 'none', objectFit: 'fill', transform: `translate(${(-100 * column) / s.across}%, ${(-100 * row) / s.down}%)` }} />;
}

/** Brings the sheets beside a place before the pointer gets there. null: nobody looks yet. */
export function useSheets(s: PlayStrip | null | undefined, at: number | null) {
  const here = s && at !== null ? sheetAt(s, at).sheet : null, last = s ? Math.ceil(s.count / (s.across * s.down)) - 1 : 0;
  useEffect(() => {
    if (!s || here === null) return;
    for (const n of [here + 1, here - 1]) if (n >= 0 && n <= last) new Image().src = `${s.url}/${n}.jpg`;
  }, [s?.url, here, last]);
}
