import type { PlayStart } from '@/api/types';
import type { Playing, WordSize } from '@/player';
import { how, says, sizes, sound } from '@/player/choices';
import { EVENS, EVEN_SAYS } from '@/player/even';
import { even, type Film, type Line } from './couch';
import type { Dress } from './dress';

/* What a menu holds, as a list from top to bottom. couch.ts walks through the same list that Menu.tsx draws. */

export interface Pick { id: string; name: string; says?: string; /** It is this one now. undefined: it isn't one of several */ on?: boolean; icon?: 'search' | 'plus'; /** Nothing to press, movo is at it */ busy?: boolean; still?: boolean }
export type Part =
  | { kind: 'head'; text: string }
  | { kind: 'few'; label: string; one: boolean; rows: Pick[] }
  | { kind: 'seg'; label: string; items: { id: string; name: string; on: boolean }[] }
  | { kind: 'when'; says: string }
  | { kind: 'how'; word?: string; text: string }
  | { kind: 'note'; text: string };

export interface Likes { size: WordSize; dress: Dress; /** All languages that can be looked for, not only those that somebody reads */ all: boolean }
type P = Pick2<Playing, 'subtitle' | 'move' | 'speed' | 'most' | 'light' | 'dim'>;
type Pick2<T, K extends keyof T> = { [X in K]: T[X] };

export const moved = (by: number) => (by ? `${Math.abs(by)} s ${by < 0 ? 'earlier' : 'later'}` : 'As they are');

const LARGE: [WordSize, string][] = [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']], DRESSES: [Dress, string][] = [['box', 'Dark box'], ['shadow', 'Shadow'], ['yellow', 'Yellow']], SPEEDS = [0.75, 1, 1.25, 1.5];
/** The subtitles, with those that are missing, then how they look and when they come. */
export function subsOf(f: PlayStart, p: P, l: Likes): Part[] {
  const finds = f.finds ?? [], shown = finds.filter((x) => x.reads || l.all || x.state === 'looking'), more = finds.length > shown.length;
  return [
    { kind: 'head', text: 'Subtitles' },
    ...(f.subtitles.length ? [{ kind: 'few' as const, label: 'Subtitles', one: true, rows: [{ id: 'sub:', name: 'None', on: !p.subtitle }, ...f.subtitles.map((s) => ({ id: `sub:${s.id}`, name: s.name, says: s.fresh ? 'movo found them just now' : s.picture ? 'Pictures, so the server draws them into the film' : undefined, on: p.subtitle?.id === s.id }))] }] : finds.length ? [] : [{ kind: 'note' as const, text: 'There are none for this one.' }]),
    ...(finds.length ? [{ kind: 'few' as const, label: 'Look for more', one: false, rows: [...shown.map((x): Pick => {
      const id = `find:${x.language.code}`, name = x.language.name;
      return x.state === 'looking' ? { id, name: `Looking for ${name}`, says: 'You can go on watching meanwhile.', busy: true, still: true } : x.state === 'waits' ? { id, name, says: x.why ?? undefined, icon: 'search', still: true } : { id, name: `Find ${name}`, says: x.state === 'none' && x.why ? x.why : 'movo looks for some that fit this copy.', icon: 'search' };
    }), ...(more ? [{ id: 'finds', name: 'Another language', icon: 'plus' as const }] : [])] }] : []),
    ...(p.subtitle && !p.subtitle.picture ? [
      { kind: 'head' as const, text: 'Their size' }, { kind: 'seg' as const, label: 'Size of the subtitles', items: LARGE.map(([k, name]) => ({ id: `size:${k}`, name, on: l.size === k })) },
      { kind: 'head' as const, text: 'Their look' }, { kind: 'seg' as const, label: 'Look of the subtitles', items: DRESSES.map(([k, name]) => ({ id: `dress:${k}`, name, on: l.dress === k })) },
      { kind: 'head' as const, text: 'When they come' }, { kind: 'when' as const, says: moved(p.move) },
    ] : []),
  ];
}
/** The languages the film can be heard in, each with what kind of sound it is, and how even it is. An older movo doesn't say that, and some films can't have it. */
export const soundOf = (f: PlayStart): Part[] => [
  { kind: 'head', text: 'Sound' },
  f.sounds.length ? { kind: 'few', label: 'Sound', one: true, rows: f.sounds.map((s) => { const x = sound(s); return { id: `sound:${s.id}`, name: x.name, says: x.says || undefined, on: s.on }; }) } : { kind: 'note', text: 'There is none in this one.' },
  ...(f.even && f.sounds.length ? [{ kind: 'head' as const, text: 'Even sound' }, { kind: 'seg' as const, label: 'Even sound', items: EVENS.map(([k, name]) => ({ id: `even:${k}`, name, on: f.even === k })) }, { kind: 'how' as const, text: EVEN_SAYS }] : []),
];

/** How fast it runs, how large the picture is, and why it plays the way it does. */
export function speedOf(f: PlayStart, p: P): Part[] {
  const why = how(f, p.most, p.light);
  return [
    { kind: 'head', text: 'Speed' }, { kind: 'seg', label: 'Speed', items: SPEEDS.map((v) => ({ id: `rate:${v}`, name: v === 1 ? 'Normal' : `${v}`, on: p.speed === v })) },
    { kind: 'head', text: 'Picture' }, { kind: 'few', label: 'Size of the picture', one: true, rows: sizes(f, p.most).map((s) => ({ id: `most:${s.most}`, name: s.name, says: says(s.most, f, p.dim) || undefined, on: p.most === s.most })) },
    { kind: 'how', word: why.word, text: why.text },
  ];
}

/** What of it can be chosen, line by line, and where somebody begins: at the first thing that is on. */
export function spotsOf(parts: Part[]): NonNullable<Film['menu']> {
  const all: Line[] = parts.flatMap((x): Line[] => (x.kind === 'few' ? x.rows.filter((r) => !r.still).map((r) => even([r.id])) : x.kind === 'seg' ? [even(x.items.map((i) => i.id))] : x.kind === 'when' ? [[{ id: 'move:-1', x: 0, w: 0.24 }, { id: 'move:1', x: 0.785, w: 0.215 }]] : []));
  // Nothing to choose: then what it says has the focus, so a screen reader reads it
  if (!all.length && parts.some((x) => x.kind === 'note')) all.push(even(['note']));
  const on = parts.flatMap((x) => (x.kind === 'few' ? x.rows.filter((r) => r.on).map((r) => r.id) : x.kind === 'seg' ? x.items.filter((i) => i.on).map((i) => i.id) : []))[0];
  return { all, now: on ?? all[0]?.[0]?.id ?? '' };
}
