import { useLocation, useSearchParams } from 'react-router';
import type { Spot } from './api';

/** What is open on the page of a title. It stands in the address, so a line on the overview or in a message can lead right to it. */
export interface Open { on: 'all' | 'add' | 'one' | 'eps' | 'wrong' | 'time' | 'pick' | 'file' | 'folder'; lang?: string; spot?: Spot | null }
/** What the next window says on top, such as what was just put right. */
interface Said { title: string; text: string }

const KEY = 'subtitles', ON = ['all', 'add', 'one', 'eps', 'wrong', 'time', 'pick', 'file', 'folder'];
export const write = ({ on, lang, spot }: Open) => [lang, spot?.season, spot?.episode, on === 'one' || (on === 'eps' && !spot) ? undefined : on].filter((x) => x != null).join('.') || on;
/** "all", "hu", "hu.1.4", "hu.wrong", "hu.1.4.time". A language alone is a film, or all episodes of a series. */
function read(text: string, series: boolean): Open {
  const all = text.split('.'), on = ON.includes(all.at(-1)!) ? (all.pop() as Open['on']) : undefined, [lang, season, episode] = all, spot = season && episode ? { season: +season, episode: +episode } : null;
  return { on: on ?? (series && !spot ? 'eps' : 'one'), lang, spot };
}

export function useOpenWindow() {
  const [, set] = useSearchParams();
  return (what: Open | null, said?: Said) => set((p) => { const next = new URLSearchParams(p); if (what) next.set(KEY, write(what)); else next.delete(KEY); return next; }, { replace: true, preventScrollReset: true, state: said ? { said } : null });
}
export function useOpened(series: boolean) {
  const [p] = useSearchParams(), text = p.get(KEY), state = useLocation().state as { said?: Said } | null;
  return { open: text ? read(text, series) : null, said: state?.said };
}
