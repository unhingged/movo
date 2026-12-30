import type { LibraryTitle } from '../../api/types';
import { Icon, many } from '../../kit';
import { useOpen } from './api';
import './pieces';

// The library's filter: what is missing has one home, and it is only there while something is

export const Missing = ({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) => <button type="button" className="si-chip sb-chip" data-k="sb-chip" aria-pressed={on} onClick={() => onChange(!on)}><Icon name={on ? 'check' : 'captions'} />Subtitles missing</button>;

/** What a title lacks, below its poster. */
export const lacks = ({ lacks: l, title }: LibraryTitle) => l && (title.kind === 'series' ? `${many(l.episodes, 'episode')} without ${l.language.name}` : `No ${l.language.name} yet`);

/** Only when it is true: while movo can't sign in or save, somebody has to do something. */
export function Calm() {
  const open = useOpen().data;
  return open?.some((n) => n.kind !== 'outOfStep') ? null : <p className="me-text sb-calm">movo looks for these by itself. There is nothing for you to do.</p>;
}
