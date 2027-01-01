import type { TitleCard } from '../../api/types';

/* The wide picture of a title and its name as lettering, for the top of Discover and for its own page. Both ask for the same address, so the picture
   can stay where it is on the way from one to the other (stays in move.ts). */
export interface Pictures { wide: string; name: string; dark: boolean }
export const NONE: Pictures = { wide: '', name: '', dark: false };
/** What is here already, by title. */
export const have = new Map<string, Pictures>();
const asked = new Map<string, Promise<void>>();

/** How long a page waits for its pictures before it shows what it has. */
export const FIRST = 1500;

const picture = async (src: string) => { const i = new Image(); i.src = src; try { await i.decode(); return i; } catch { return null; } };
/** 1280 points are enough for a laptop. On a large or a dense screen the whole picture comes. */
const large = () => Math.max(innerWidth, (Math.min(innerHeight * 0.74, 900) * 16) / 9) * devicePixelRatio > 1600;

/** For a name of which movo doesn't say whether it is white. Black lettering, made for white paper, is shown in white. Everything else keeps its colours: yellow letters with a thick black edge are dark on average too, and all in white they were one blot. The limit is the one of the apps (phone/find/colour.ts). Without a part one can see through it isn't lettering, and movo writes the name itself. */
function ink(img: HTMLImageElement) {
  const w = 160, h = Math.max(1, Math.round((w * img.naturalHeight) / img.naturalWidth)), at = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true })!;
  at.drawImage(img, 0, 0, w, h);
  const px = at.getImageData(0, 0, w, h).data;
  let count = 0, sum = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3]! > 127) { count++; sum += (px[i]! + px[i + 1]! + px[i + 2]!) / 765; }
  return !count || count > w * h * 0.9 ? '' : sum / count < 0.2 ? 'dark' : 'light';
}

export function load(t: Pick<TitleCard, 'id' | 'hasBackdrop' | 'hasLettering' | 'ink'>) {
  const before = asked.get(t.id);
  if (before) return before;
  const at = `/api/art/${encodeURIComponent(t.id)}`, src = [`${at}/backdrop${large() ? '?size=large' : ''}`, `${at}/lettering${t.ink === 'white' ? '?white=1' : ''}`] as const;
  const all = Promise.all([t.hasBackdrop ? picture(src[0]) : null, t.hasLettering ? picture(src[1]) : null]).then(([wide, name]) => {
    const kind = name ? ink(name) : '';
    have.set(t.id, { wide: wide ? src[0] : '', name: kind && src[1], dark: kind === 'dark' && t.ink !== 'colours' });
    // What didn't come is asked for again the next time
    if ((t.hasBackdrop && !wide) || (t.hasLettering && !name)) asked.delete(t.id);
  });
  asked.set(t.id, all);
  return all;
}
export const within = (ms: number, all: Promise<void>) => Promise.race([all, new Promise<void>((done) => setTimeout(done, ms))]);
