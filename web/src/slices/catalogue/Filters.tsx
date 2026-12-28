import { Seg } from '../../kit';
import type { Narrow } from './api';
import { Pick } from './pieces';

export const NONE: Narrow = { kind: '', genre: '', year: '', rating: '', language: '', service: '' };
const YEARS = Array.from({ length: new Date().getFullYear() - 1919 }, (_, i) => String(new Date().getFullYear() + 1 - i));

/** Next to the name of a genre on the page Search. The server also narrows by language and by streaming service. */
export function Filters({ by, kinds, set }: { by: Narrow; kinds: boolean; set: (change: Partial<Narrow>) => void }) {
  const pick = (k: keyof Narrow) => ({ value: by[k], onChange: (v: string) => set({ [k]: v }) });
  return (
    <div className="me-narrow" role="group" aria-label="Filters">
      {kinds && <Seg label="Kind" items={[['', 'All'], ['movie', 'Movies'], ['series', 'Series']]} {...pick('kind')} />}
      <Pick label="Year" items={[['', 'Any year'], ...YEARS.map((y): [string, string] => [y, y])]} {...pick('year')} />
      <Pick label="Rating" items={[['', 'Any rating'], ['6', '6 or better'], ['7', '7 or better'], ['8', '8 or better']]} {...pick('rating')} />
    </div>
  );
}
