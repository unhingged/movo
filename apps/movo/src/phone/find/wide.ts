/* The wide picture of a title, ready to be drawn. As large as movo's server has it, reading one takes an iPhone some 70 ms, and it would do that on the thread that moves the page, just when the page begins to grow. So it is read beforehand, beside it. Never with a size: the device's library would store the smaller copy too, at full quality, which makes 12 MB of a picture of 2 (kit/cache.ts). */
import { Image, type ImageRef } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { art } from '@/api/client';

/** An Android phone reads every picture beside that thread by itself. */
export const READS = Platform.OS === 'ios';
/** Read, one takes some 33 MB of memory, so only the last few stay, and what can be seen somewhere. */
const MOST = 3, kept = new Map<string, ImageRef>(), shown = new Set<{ id: string; ref: ImageRef }>(), going = new Map<string, Promise<boolean>>();
const ready = (id: string) => { const is = kept.get(id); if (is) return is; for (const x of shown) if (x.id === id) return x.ref; return undefined; };
export const isReady = (id: string) => !!ready(id);
/** Fetches it, unless it is on the phone, and reads it. False: it doesn't come. */
export function wideReady(id: string): Promise<boolean> {
  const old = going.get(id), is = ready(id);
  if (is) { kept.delete(id); kept.set(id, is); return Promise.resolve(true); }
  if (old) return old;
  const now = Image.loadAsync(art(`/art/${encodeURIComponent(id)}/backdrop?size=large`)).then((ref) => { kept.set(id, ref); for (const k of kept.keys()) { if (kept.size <= MOST) break; kept.delete(k); } return true; }, () => false).finally(() => going.delete(id));
  going.set(id, now);
  return now;
}
/** Fetches it for later, and doesn't read it. expo-image would fetch it again every time, also when it is there. */
export async function wideHere(id: string): Promise<void> { const { uri, headers } = art(`/art/${encodeURIComponent(id)}/backdrop?size=large`); if (!READS || !(await Image.getCachePathAsync(uri))) await Image.prefetch(uri, { headers, cachePolicy: 'disk' }); }
/** The picture, once it can be drawn. first: it was ready from the start, so it needn't fade in. Null: nobody asks for it here. */
export function useWidePicture(id: string | null, onGone?: () => void): { id: string | null; ref?: ImageRef; first: boolean } {
  const of = (id: string | null) => ({ id, ref: id ? ready(id) : undefined, first: true }), [has, set] = useState<ReturnType<typeof useWidePicture>>(() => of(id)), fails = useRef(onGone), now = has.id === id ? has : of(id);
  fails.current = onGone;
  if (now !== has) set(now);
  useEffect(() => {
    if (!id || now.ref) return;
    let here = true;
    void wideReady(id).then((there) => { if (!here) return; if (there) set({ id, ref: ready(id), first: false }); else fails.current?.(); });
    return () => { here = false; };
  }, [id, !!now.ref]);
  useEffect(() => { if (!id || !now.ref) return; const me = { id, ref: now.ref }; shown.add(me); return () => { shown.delete(me); }; }, [id, now.ref]);
  return now;
}
