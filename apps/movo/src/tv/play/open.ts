/** A page that is open, and what somebody sees of it: the title it is about, or the one that lies over it. card: as a large card, and not as a whole page. */
export interface Page { title: string | null; card: boolean }
/** Where a title is open already, so that nobody gets a second page of it. back: so many pages behind the one in front. What lies under something else doesn't count. No React in here. */
export function whereOpen(id: string, all: Page[]): { back: number; card: boolean } | null {
  const i = all.findLastIndex((p) => p.title === id);
  return i < 0 ? null : { back: all.length - 1 - i, card: all[i]!.card };
}
