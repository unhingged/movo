import type { Playing } from '@/player';

export const when = (seconds: number) => new Date(Date.now() + seconds * 1000).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' });
/** "Season 1, episode 9. Nobody's Listening!", or when a film is over */
export function under(p: Playing): string {
  const f = p.film;
  if (!f) return '';
  const ends = `Ends at ${when((p.length - p.at) / p.speed)}`;
  return f.episode == null ? (p.length ? ends : '') : `Season ${f.season}, episode ${f.episode}.${f.episodeName ? ` ${f.episodeName}` : ''}`;
}
/** What is said about it in a list: beside the picture a film with chapters has them where a series has its episodes */
export const parts = (p: Playing) => p.film != null && p.film.episode == null && p.film.chapters.length > 1;
/** The quiet line at the title of an episode, short: "S1 E4 · Nobody's Listening!". What is read out says it in full */
export const called = (f: { season: number | null; episode: number | null; episodeName: string | null }) => (f.episode == null ? '' : [`S${f.season} E${f.episode}`, f.episodeName].filter(Boolean).join(' · '));
export const ends = (p: Playing) => `Ends at ${when((p.length - p.at) / p.speed)}`;
