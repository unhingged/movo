/* The letterings of titles, decoded, and how large they are: their place is right before they are seen. */
import { Image, type ImageRef } from 'expo-image';
import { lettering } from '@/api/client';
import { ink } from '@/phone/find/colour';
import type { Ink } from '@/phone/find/inks';
import { inkReady, inks } from '@/phone/find/white';

export interface Letters { ref: ImageRef; ratio: number }
/** null: there is none, or it isn't a lettering. */
const known = new Map<string, Letters | null>(), going = new Map<string, Promise<void>>();
/** undefined: nobody has looked yet. */
export const lettersOf = (id: string) => known.get(id);
async function drawn(id: string, says: Ink): Promise<Letters | null> {
  const url = lettering(id, says === 'white'), size = { maxWidth: 1400, maxHeight: 1400 }, ref = await Image.loadAsync(url, size), kind = await Image.generateThumbhashAsync(ref).then(ink, () => 'light' as const);
  // Black letters would drown in the dark behind them, so they come in white, unless movo says that they keep their colours
  return kind ? { ref: kind === 'dark' && says !== 'colours' ? await Image.loadAsync(url, { ...size, tintColor: '#ffffff' }) : ref, ratio: ref.width / Math.max(1, ref.height) } : null;
}
inks.again(async (id, says) => { const next = known.has(id) ? await drawn(id, says) : undefined; return () => { if (next !== undefined) known.set(id, next); }; });
export function letteringReady(id: string): Promise<void> {
  if (known.has(id)) return Promise.resolve();
  const old = going.get(id);
  if (old) return old;
  const now = (async () => { known.set(id, await drawn(id, await inkReady(id))); })().catch(() => { known.set(id, null); }).finally(() => { going.delete(id); });
  going.set(id, now);
  return now;
}
