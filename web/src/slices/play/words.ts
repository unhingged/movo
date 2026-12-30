import type { ScreenKind } from '../../api/types';

const two = (n: number) => String(n).padStart(2, '0');

/** "1:04:12", "21:00" */
export function time(s: number): string {
  const all = Math.max(0, Math.floor(s)), h = Math.floor(all / 3600), m = Math.floor(all / 60) % 60;
  return h ? `${h}:${two(m)}:${two(all % 60)}` : `${m}:${two(all % 60)}`;
}

/** "1 h 45 min", "23 min" */
export function mins(s: number): string {
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}

/** The time of day when it ends, with 24 hours like every time in movo. */
export const ends = (left: number) => new Date(Date.now() + left * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

export const KIND: Record<ScreenKind, string> = { browser: 'browser', iphone: 'iPhone', ipad: 'iPad', android: 'Android phone', appleTv: 'Apple TV', androidTv: 'Android TV' };

/** Where a film or an episode plays. from: 0 begins again, and nothing goes on where somebody stopped. */
export function watch(id: string, at?: { season: number | null; episode: number | null } | null, from?: number): string {
  const q = new URLSearchParams();
  if (at?.season != null && at.episode != null) { q.set('season', String(at.season)); q.set('episode', String(at.episode)); }
  if (from != null) q.set('from', String(from));
  return `/watch/${encodeURIComponent(id)}${q.size ? `?${q}` : ''}`;
}
