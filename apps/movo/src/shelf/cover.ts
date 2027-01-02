/* The name of a title in the top left corner of its picture on the Home Screen, as Apple does it. An Apple TV draws only the picture there, so movo puts the name into it.
 * Only the sizes, the names of the files and when one is made again, so that it can be tested. modules/top-shelf/ios/Cover.swift draws. All of it for a screen of 1920 by 1080. */
import type { Item, Said } from './pick';

/** In line with the first icon below and with the button Play */
const AT = { x: 90, y: 72 };
const WIDE = 400, HIGH = 162;
/** A lettering that fills its place in both directions looks larger than a long or a tall one, so it gets a little less */
const AREA = 56_000;
/** A written name needs more width, or most would take two lines */
const WRITTEN = 560;

/** The place of a lettering: how large it is in its file, without the empty room around it. */
export function placed({ width, height }: { width: number; height: number }) {
  const ratio = width / height, wide = Math.min(WIDE, HIGH * ratio, Math.sqrt(AREA * ratio));
  return { ...AT, width: wide, height: wide / ratio, size: 0, line: 0 };
}
/** The place of a written name. As large as on movo's pages, and smaller when it is long (src/tv/stage/Name.tsx). */
export function written(name: string) {
  const [size, line] = name.length > 40 ? [42, 46] : name.length > 20 ? [54, 57] : [72, 72];
  return { ...AT, width: WRITTEN, height: HIGH, size, line } as const;
}

/** What this one was drawn from. letters: null when the server had none, or not in time */
export interface From {
  back: string;
  letters: string | null;
  /** The name is written, not drawn */
  written: boolean;
  /** What the server said of its colours: 'white' has an address of its own, and 'colours' is never made white here. Missing when it said nothing */
  ink?: 'white' | 'colours';
}
/** One more whenever they are drawn in another way: then all are made again */
const DRAWN = 1;
/** Another name for another picture. An Apple TV keeps what it has seen under a name, and what is there under the right name needn't be made again. */
export function fileOf(id: string, title: string, { back, letters, written, ink }: From): string {
  let h = 0x811c9dc5;
  for (const c of JSON.stringify([DRAWN, back, letters, written ? title : null, ...(ink === 'colours' ? [ink] : [])])) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0;
  return `${encodeURIComponent(id)}-${h.toString(36)}.jpg`;
}

/** What the server has now. 'same': still what it was. 'none': it has nothing. 'failed': nobody knows */
export type Got = { mark: string; bytes: Uint8Array } | 'same' | 'none' | 'failed';
export interface Ways {
  /** was: the mark of what is there already */
  ask: (what: 'back' | 'letters', was?: string | null) => Promise<Got>;
  there: (picture: string) => boolean;
  /** Draws it into the folder, under the name that as() gives it */
  draw: (back: Uint8Array, letters: Uint8Array | null, as: (written: boolean) => Item) => Promise<Item>;
}
/**
 * The title with its picture, which is in the folder then. was: what stands there now. It stays when nothing changed, and when something doesn't come: what is there is better than nothing.
 * lettered: the server says that there is a lettering. ink: and what it says of its colours. sure: it was asked not long ago. late: something didn't come, so it's worth asking again soon.
 */
export async function covered(one: Said, lettered: boolean, was: Item | undefined, sure: boolean, { ask, there, draw }: Ways, ink?: From['ink']): Promise<{ item: Item | null; late: boolean }> {
  const as = (from: From): Item => ({ ...one, picture: fileOf(one.id, one.title, from), from });
  const old = was && as(was.from).picture === was.picture && there(was.picture) ? as(was.from) : null, had = old?.from, same = had?.ink === ink, keep = (late: boolean) => ({ item: old, late });
  if (old && sure && same && (had?.letters || !lettered)) return keep(false);
  let [back, letters] = await Promise.all([ask('back', had?.back), lettered ? ask('letters', same ? had?.letters : null) : ('none' as const)]);
  if (back === 'none') return keep(false);
  if (back === 'failed' || (letters === 'failed' && (back === 'same' || had?.letters))) return keep(true);
  if (back === 'same' && (letters === 'same' || (letters === 'none' && !had?.letters))) return keep(false);
  // One of the two is another one now, and both are needed to draw
  if (back === 'same') back = await ask('back');
  if (letters === 'same') { letters = await ask('letters'); if (letters === 'failed') return keep(true); }
  if (typeof back === 'string') return keep(true);
  const { mark } = back, drawn = typeof letters === 'string' ? null : letters;
  return { item: await draw(back.bytes, drawn?.bytes ?? null, (written) => as({ back: mark, letters: drawn?.mark ?? null, written, ...(ink && { ink }) })), late: letters === 'failed' };
}
