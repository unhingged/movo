/** What decides whether a page answers Back itself, before an Apple TV closes it. */
export interface Stand { /** This page is the one in front */ mine: boolean; /** It lies over another one, and has no menu */ deep: boolean; /** It is one that goes to its start first, although it lies over another one */ tops: boolean; /** It is scrolled */ away: boolean; /** The menu at the side is open */ menu: boolean; /** Sheets and questions over it */ over: number; /** A film lies over it */ plays: boolean }
/** start: it goes to its start. menu: the menu opens. null: Back does what it always does, it closes what lies on top, or the page. */
export function pageBack(s: Stand): 'start' | 'menu' | null {
  if (!s.mine || s.menu || s.over > 0 || s.plays) return null;
  if (s.deep) return s.tops && s.away ? 'start' : null;
  return s.away ? 'start' : 'menu';
}
