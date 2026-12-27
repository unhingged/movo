import { Button, Seg } from '../../kit';
import { useFilters, type Narrow } from './api';
import { Pick } from './pieces';

export const NONE: Narrow = { kind: '', genre: '', year: '', rating: '', language: '', service: '' };
const YEARS = Array.from({ length: new Date().getFullYear() - 1919 }, (_, i) => String(new Date().getFullYear() + 1 - i));

/* Finished, and shown nowhere: the approved prototype only has the menu with the genres. To show it, put <Filters by={by} set={set} /> first on the Discover page. */
export function Filters({ by, set }: { by: Narrow; set: (change: Partial<Narrow>) => void }) {
  const f = useFilters().data, pick = (k: keyof Narrow) => ({ value: by[k], onChange: (v: string) => set({ [k]: v }) });
  return (
    <div className="me-narrow" role="group" aria-label="Filters">
      <Seg label="Kind" items={[['', 'All'], ['movie', 'Movies'], ['series', 'Series']]} {...pick('kind')} />
      <Pick label="Year" items={[['', 'Any year'], ...YEARS.map((y): [string, string] => [y, y])]} {...pick('year')} />
      <Pick label="Rating" items={[['', 'Any rating'], ['6', '6 or better'], ['7', '7 or better'], ['8', '8 or better']]} {...pick('rating')} />
      <Pick label="Language" items={[['', 'Any language'], ...(f?.languages ?? []).map((l): [string, string] => [l.id, l.name])]} {...pick('language')} />
      {(!f || f.services.length > 0) && <Pick label="Streaming service" items={[['', 'Any service'], ...(f?.services ?? []).map((s): [string, string] => [s.id, s.name])]} {...pick('service')} />}
      {Object.values(by).some(Boolean) && <Button plain onClick={() => set(NONE)}>Clear</Button>}
      {f && f.services.length > 0 && <small className="me-just">Streaming services from JustWatch, for {new Intl.DisplayNames('en', { type: 'region' }).of(f.region)}</small>}
    </div>
  );
}
