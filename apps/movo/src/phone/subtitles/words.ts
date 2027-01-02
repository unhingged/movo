/* The words of web/src/slices/subtitles/words.ts that the settings need. Change both. */
import type { SubtitleLanguage, SubtitleSettings } from '@/api/types';
import { list, many } from '@/look';

export const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const midnight = (d: Date) => new Date(d).setHours(0, 0, 0, 0), away = (d: Date) => Math.round((midnight(d) - midnight(new Date())) / 86_400_000), clock = (at: string) => new Date(at).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' });
/** "today", "tomorrow", "on Wednesday", "on 3 January" */
function day(at: string): string {
  const d = new Date(at), n = away(d);
  return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `on ${d.toLocaleDateString('en-GB', n < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' })}`;
}
/** The service says itself when its day starts anew, so there is a time and never "midnight". */
export const goesOn = (at: string | null, alone = false) => (at ? `movo goes on ${alone ? 'by itself ' : ''}${day(at)} at ${clock(at)}` : 'movo goes on by itself soon');
/** "18:20", "yesterday, 18:20", "24 December, 18:20" */
export function since(at: string): string {
  const d = new Date(at), n = away(d);
  return n >= 0 ? clock(at) : `${n === -1 ? 'yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}, ${clock(at)}`;
}

/* Ten that many people read, and what this phone speaks. The rest comes with More languages */
const FEW = ['hu', 'en', 'de', 'fr', 'es', 'it', 'ro', 'sk', 'ko', 'ja'];
const HERE = new Intl.DateTimeFormat().resolvedOptions().locale.split('-')[0];
const known = (c: string) => FEW.includes(c) || HERE === c, rank = (c: string) => (FEW.includes(c) ? FEW.indexOf(c) : 99);
export const inOrder = (all: SubtitleLanguage[]) => [...all].sort((a, b) => rank(a.code) - rank(b.code) || a.name.localeCompare(b.name));
export const few = (all: SubtitleLanguage[], chosen: string[]) => inOrder(all).filter((l) => known(l.code) || chosen.includes(l.code));
export const nameOf = (all: SubtitleLanguage[], code: string) => all.find((l) => l.code === code)?.name ?? code;
export const spoken = (s: SubtitleSettings) => list(s.home.map((c) => nameOf(s.all, c)));

/** The server says the same, and shows a key this way too. */
export const isKey = (key: string) => /^[!-~]{1,200}$/.test(key);
export const masked = (key: string) => `••••••••${key.length < 12 ? '' : key.slice(-4)}`;
export const usedUp = (v: { most: number | null }) => (v.most ? `Today's ${v.most} are used up` : "Today's are used up");
export const waiting = (n: number) => `${many(n, 'title')} ${n === 1 ? 'waits' : 'wait'}`;
