import { Image, type ImageProps } from 'expo-image';
import { useEffect, useState } from 'react';
import { art, useMe } from '../api/client';
import { makesSharp } from '../api/sharp';

/** Pictures of episodes that had no sharp one yet. Whoever comes back to one sees the small one at once. */
const small = new Set<string>();
/** movo makes sharp ones only as long as somebody asks, so this asks again while the picture is on the screen. After three minutes something is in the way, most likely a film. */
const AGAIN = 10_000, TIMES = 18, SOON = 500;
interface At { path: string; small: boolean; /** The sharp one is on the screen */ sharp: boolean; n: number; waits: boolean }
const begins = (path: string): At => ({ path, small: small.has(path), sharp: false, n: 0, waits: false });

/**
 * The picture of an episode: the sharp one, and the small one until movo has made it. A movo that makes none is only asked for the small one.
 * little: a place of up to 120 points. TMDB's small one is enough there, and a list with 200 of them would otherwise have movo fetch 200 large ones.
 */
export function Still({ path, little, onDisplay, onError, ...look }: Omit<ImageProps, 'source' | 'recyclingKey'> & { path: `/${string}`; little?: boolean }) {
  const [had, set] = useState(() => begins(path)), at = had.path === path ? had : begins(path), { n, waits } = at, makes = makesSharp(useMe(false).data) && !little, over = !makes || (waits && n >= TIMES);
  // Where movo doesn't answer, the small one is often on the device already
  useEffect(() => { if (!makes || at.small || at.sharp) return; const t = setTimeout(() => set((o) => ({ ...(o.path === path ? o : begins(path)), small: true })), SOON); return () => clearTimeout(t); }, [path, makes, at.small, at.sharp]);
  useEffect(() => { if (!waits || over) return; const t = setTimeout(() => set({ path, small: true, sharp: false, n: n + 1, waits: false }), AGAIN); return () => clearTimeout(t); }, [path, n, waits, over]);
  return (
    <>
      {(at.small || !makes) && <Image {...look} source={art(little ? `${path}?size=small` : path)} recyclingKey={path} onDisplay={onDisplay} onError={onError} />}
      {makes && !waits && <Image {...look} key={`${path} ${n}`} source={art(`${path}/sharp`)} onDisplay={() => { small.delete(path); set((o) => ({ ...(o.path === path ? o : begins(path)), sharp: true })); onDisplay?.(); }} onError={() => { small.add(path); set({ path, small: true, sharp: false, n, waits: true }); }} />}
    </>
  );
}
