import type { SignName } from './Sign';

/* What the menu at the side knows without a screen: what stands in it, what opens it, and what Back does. */

/** What opened it. That decides what Back does while it is open. */
export type How = 'left' | 'up' | 'back';
/** The pages that have it. Everything else lies over one of them. */
export type Place = '/' | '/search' | '/library' | '/requests' | '/downloads';
export interface Entry { id: Place | '/inbox' | 'who'; title: string; icon: SignName; /** So many things wait there. 0: none, and nothing is drawn */ count: number }

/** From top to bottom. Over them stands who is watching, and leads to their account. What is new for somebody who doesn't run movo is counted once, at the inbox: the same number at the requests would say it twice. */
export function entriesOf({ boss, asked, downloads, unread }: { boss: boolean; asked: number; downloads: number; unread: number }): Entry[] {
  return [
    { id: '/search', title: 'Search', icon: 'search', count: 0 },
    { id: '/', title: 'Home', icon: 'home', count: 0 },
    { id: '/library', title: 'Library', icon: 'library', count: 0 },
    { id: '/requests', title: 'Requests', icon: 'requests', count: boss ? asked : 0 },
    ...(boss ? [{ id: '/downloads' as const, title: 'Downloads', icon: 'download' as const, count: downloads }] : []),
    { id: '/inbox', title: 'Inbox', icon: 'bell', count: unread },
    { id: 'who', title: 'Who is watching?', icon: 'people', count: 0 },
  ];
}
/** Where somebody is. null: on a page that lies over another one, and there is no menu there. */
export const placeOf = (all: Entry[], path: string): Entry | null => all.find((e) => e.id === path && e.id !== '/inbox') ?? null;
/** For a screen reader. While the menu is closed it says that something waits, and not how much. */
export const signSays = (place: string, waits: boolean) => `Menu. You are on ${place}${waits ? '. Something waits' : ''}`;
export const entrySays = (e: Entry) => (e.count ? `${e.title}, ${e.count} new` : e.title);
/** Three digits are as wide as the number may get. */
export const countSays = (n: number) => (n > 99 ? '99+' : String(n));

/** An arrow that leads nowhere: does it open the menu? In the search Left stays in the letters. */
export const opensBy = (x: number, y: number, path: string): How | null => (x < 0 ? (path === '/search' ? null : 'left') : y < 0 ? 'up' : null);

export interface Stands { /** Sheets and questions over the page */ over: number; menu: How | null; /** The page lies over another one */ deep: boolean; /** It is scrolled */ away: boolean; /** It goes to its start before Back leaves it */ tops: boolean; home: boolean; android: boolean }
/** shut: what lies on top closes. close: the menu does. start: to the start of the page. back: the page before. menu: the menu opens. home: to Home. tv: the TV does what it always does, and from Home that closes movo. */
export type Does = 'shut' | 'close' | 'start' | 'back' | 'menu' | 'home' | 'tv';
export function backDoes(s: Stands): Does {
  if (s.over) return 'shut';
  // Whoever came with Left goes back to where they were. Whoever came with Back or Up is on the way out
  if (s.menu) return s.menu === 'left' ? 'close' : s.home ? 'tv' : 'home';
  // An Apple TV closes a page that lies over another one by itself, and the page asks for the key when it wants it (Room.tsx)
  if (s.deep) return s.android && s.tops && s.away ? 'start' : 'tv';
  return s.away ? 'start' : 'menu';
}
