/* What only some sites ask for, in movo's words. The words are those of web/src/slices/indexers/More.tsx. Change both. */
import type { SiteField, SiteView } from '@/api/types';
import { cap } from '@/api/indexers';
import type { Test, Typed } from './form';

/** The settings that are in hundreds of site files, in movo's own words: [name, more about it, its choices]. All others keep the words of their file. */
const WORDS: Record<string, [label: string, sub?: string, choices?: Record<string, string>]> = {
  sort: ['What it shows first', '', { created: 'The newest', added: 'The newest', date: 'The newest', time: 'The newest', seeders: 'The most shared', size: 'The largest', title: 'By name', name: 'By name' }],
  type: ['In which order', '', { desc: 'As usual', asc: 'Turned around' }],
  freeleech: ['Only free downloads', "Those the site doesn't count against you. movo finds less then."],
  pin: ['PIN there', 'The number you sign in with, next to your password.'],
  passkey: ['Passkey', 'A second long code on your profile page there.'],
  passan: ['Answer to the security question', 'Only if you set one there. Otherwise leave it empty.'],
  uploader: ['Only from one person', 'A name from the site. Empty means everybody.'],
  onlyupload: ['Only those where just your upload counts', "The site doesn't count what you download."],
  freeleech_50: ['Only free and half free downloads', "Those the site counts half or not at all. movo finds less then."],
  stripcyrillic: ['Leave out Cyrillic letters'],
  addrussiantotitle: ['Add RUS to every name', 'So that movo sees that they are in Russian.'],
  addrussian: ['Add RUSSIAN to every name', 'So that movo sees that they are in Russian.'],
  sonarr_compatibility: ['Add the season to the names', 'Some names there leave it out.'],
  radarr_compatibility: ['Search without the year', 'movo adds it to the names afterwards.'],
  strip_s01: ['Search without the first season', "Some names there don't say it when there is only one."],
  multilang: ['Read MULTi as one language', 'Releases with several languages say MULTi.'],
  multilanguage: ['That language'],
  vostfr: ['Count French subtitles as English'],
  single_file_release_use_filename: ['Take the name from the file', 'For releases that are one file.'],
  info_activity: ['When an account ends'],
  info_tpp: ['For more results'],
  info_2fa: ['With two-step sign-in'],
};
/** The same thing under another name. */
const SAME: [RegExp, string][] = [[/^Sort requested from site/, 'sort'], [/^Order requested from site/, 'type'], [/^Results Per Page$/i, 'info_tpp']];
/** A field in movo's words, or in those of its file. Some names there are a whole explanation, so what follows the name goes under it. */
export function wordsOf(f: SiteField): [label: string, sub?: string, choices?: Record<string, string>] {
  const ours = WORDS[f.id] ?? WORDS[SAME.find(([said]) => said.test(f.label))?.[1] ?? ''];
  if (ours) return ours;
  const label = f.label.length > 116 ? f.label.replace(/\s+\S*$/, ' …') : f.label.replace(/\.$/, ''), two = label.length > 44 && /^(.{6,60}?)(?: - |, | \(|\. )(.+?)\)?$/.exec(label);
  return two ? [two[1]!, cap(two[2]!)] : [label];
}
export const nameOf = (f: SiteField) => wordsOf(f)[0];
export const choicesOf = (f: SiteField) => (f.choices ?? []).map((c): [string, string] => [c.id, wordsOf(f)[2]?.[c.label.toLowerCase()] ?? c.label]);
/** Notes are written by other people, and some are long. */
export const short = (t: string) => (t.length <= 260 ? t : `${t.slice(0, 250).replace(/\s+\S*$/, '')} …`);

export interface Asked { site: SiteView; typed: Typed; saved?: boolean; values?: Record<string, string> | null }
export const mains = (s: SiteView) => (s.fields ?? []).filter((f) => f.main && f.kind !== 'note' && f.kind !== 'switch');
export const valueOf = (f: SiteField, { typed, values }: Pick<Asked, 'typed' | 'values'>) => typed.fields[f.id] ?? values?.[f.id] ?? f.start ?? '';
/** How to find the key or the PIN there. movo says itself when a code is needed. */
export const clues = (s: SiteView) => (s.fields ?? []).filter((f) => f.main && f.kind === 'note' && f.id !== 'info_2fa');
/** Without these nobody gets in. Others are only for those who switched something on there, so they never hold the test back. */
const needed = (f: SiteField) => f.id === 'pin' || f.id === 'passkey';
export const told = ({ site, saved, ...p }: Asked) => mains(site).filter(needed).every((f) => !!valueOf(f, p).trim() || (saved && f.kind === 'secret'));
export const fine = (p: Asked & { test: Test }) => told(p) && !mains(p.site).some((f) => p.test.bad(f.id));
