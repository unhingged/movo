import { DEVICE } from '../api/device';
import type { PlaySound, PlayStart } from '../api/types';
import { isBright, type Dim } from './light';

/** The sizes of the picture. most is in kbit a second, and an hour of it needs that many times 0.45 MB. */
export const SIZES: { most: number; name: string; says: string }[] = [
  { most: 0, name: 'As it is', says: '' },
  { most: 8000, name: 'Good', says: '1080p. 3.6 GB an hour' },
  { most: 4000, name: 'Small', says: '720p. 1.8 GB an hour' },
  { most: 1500, name: 'Very small', says: '480p, for a bad line. 0.7 GB an hour' },
];
/** What the size panel offers: the file itself, and what needs less than the file */
export const sizes = (film: PlayStart | null, most: number) => SIZES.filter((s) => !s.most || s.most === most || !film?.rate || s.most < film.rate);
/** The size to offer when this one is too much, for a file that needs so much itself. null: there is nothing smaller */
export const smaller = (most: number, rate = 0) => [4000, 1500].find((m) => (!most || m < most) && (!rate || m < rate)) ?? null;
/** What stands under the name of a size: for the file itself what it is and what an hour of it needs. dim: an HDR film doesn't get here as such. Made anew it has 1080p at most, and another weight than the file */
export function says(most: number, film: PlayStart | null, dim: Dim = null): string {
  if (most > 0) return SIZES.find((s) => s.most === most)!.says;
  const all = film?.facts.filter((f) => !/^\d\.\d$/.test(f) && !(dim && isBright(f))) ?? [], facts = (dim ? [...all.map((f) => (dim === 'made' && /^(8K|4K|1440p)$/.test(f) ? '1080p' : f)), 'without HDR'] : all).join(', '), hour = film?.rate && dim !== 'made' ? `${Math.max(0.1, film.rate * 0.00045).toFixed(1)} GB an hour` : '';
  return [facts, hour].filter(Boolean).join('. ');
}

/** movo writes "English, DTS 5.1". The language is the name of the row, the rest stands under it */
export function sound(s: PlaySound): { name: string; says: string } {
  const [name = s.name, ...rest] = s.name.split(', ');
  return { name, says: rest.join(', ') };
}

/** Why it plays the way it does, in one word and a sentence or two. light: the smaller picture was the app's choice, so the reason is another one */
export function how(film: PlayStart, most: number, light = false): { word: string; text: string } {
  const screen = DEVICE.tv ? 'This TV' : DEVICE.tablet ? (DEVICE.kind === 'ipad' ? 'This iPad' : 'This tablet') : 'This phone';
  if (film.how === 'asIs') return { word: 'As it is.', text: `${screen} can play the file, so the server only sends it.` };
  if (film.how === 'convert' && most > 0 && !light) return { word: 'Converted.', text: 'You chose a smaller picture, so the server makes it while you watch.' };
  return { word: film.how === 'repack' ? 'In a new wrapper.' : 'Converted.', text: film.why.filter((x) => !light || !x.startsWith('The picture gets smaller')).join(' ').replaceAll('This screen', screen).replaceAll('this screen', screen.toLowerCase().replace('tv', 'TV').replace('ipad', 'iPad')) };
}
