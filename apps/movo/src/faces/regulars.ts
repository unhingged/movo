/* The regulars: the pictures people have instead of their letter. movo keeps one word for each person, such as "owl", and the drawings are in here (art/). The app, the web app and the
   server use the same ids. Only what says who they are and what they are called, without the device, so that it can be tested. */

export interface Regular { id: string; name: string; /** What it is drawn on. It stands in its place until the picture is read */ ground: string }

/** In the order of the grid. */
export const REGULARS: readonly Regular[] = [
  { id: 'cat', name: 'Cat', ground: '#ff6b3d' },
  { id: 'owl', name: 'Owl', ground: '#12503f' },
  { id: 'ghost', name: 'Ghost', ground: '#5a54e6' },
  { id: 'dog', name: 'Dog', ground: '#8fd0f5' },
  { id: 'popcorn', name: 'Popcorn', ground: '#0d7a84' },
  { id: 'moon', name: 'Moon', ground: '#141c46' },
  { id: 'ticket', name: 'Ticket', ground: '#ffa3c4' },
  { id: 'curtain', name: 'Behind the curtain', ground: '#16060a' },
  { id: 'sofa', name: 'Sofa', ground: '#f5dfba' },
  { id: 'mug', name: 'Mug', ground: '#a9dec3' },
  { id: 'reel', name: 'Film reel', ground: '#ffd23f' },
  { id: 'lolly', name: 'Ice lolly', ground: '#c3e64d' },
];
const BY = new Map(REGULARS.map((r) => [r.id, r]));

/** Somebody, as far as their face needs it. An older movo says nothing about pictures, so picture is missing there, and that is the letter. */
export interface Faced { id: string; name: string; picture?: string | null }

/** The drawing with this id. Undefined for nobody's, and for one that only a newer app knows: then it is the letter, never an empty circle. */
export const regular = (id: string | null | undefined): Regular | undefined => (id == null ? undefined : BY.get(id));
/** Whether the movo that said this knows pictures at all. Without it nobody is offered one. */
export const canChoose = (p: Pick<Faced, 'picture'>) => p.picture !== undefined;
export const letterOf = (name: string) => [...name][0]?.toUpperCase() ?? '';
/** "Owl", or "The letter N". */
export const called = (id: string | null | undefined, name: string) => regular(id)?.name ?? `The letter ${letterOf(name)}`;

/** Who else here has which picture, by its id. In one home a picture belongs to one person. */
export type Holders = ReadonlyMap<string, string>;
export const holders = (taken: readonly { picture: string; person: { name: string } }[] | undefined): Holders => new Map((taken ?? []).map((t) => [t.picture, t.person.name]));
export const hasIt = (who: string) => `${who} has this one`;
/** For a screen reader: "Owl. Nora has this one". */
export const saysOf = (r: Regular, who?: string) => (who ? `${r.name}. ${hasIt(who)}` : r.name);

/** For somebody new: the one they have, and up to three more that nobody here has. Mixed, so that the first ones of the grid aren't always gone. */
export function fewFor(now: string | null | undefined, held: Holders): string[] {
  const free = REGULARS.map((_, i, all) => all[(i * 5 + 6) % all.length]!.id).filter((id) => !held.has(id) && id !== now);
  return [...(regular(now) ? [now!] : []), ...free].slice(0, 4);
}
