import { Group, Icon, many, Poster, Row } from '../../kit';
import type { Ask, One } from './model';

/** What somebody can do with the question on the page. */
export interface Act { yes(): void; is(t: One): void; skip(): void; undo(): void; film(path: string): void; rule(folderId: string, always: boolean): void; no(): void; back(): void; more(): void; out(): void; folder(): void; alone(): void; apart(): void; remove(): void }

/** Several titles: the posters are the buttons. */
export function Picks({ of, label, best, k, onPick }: { of: One[]; label: string; best?: string; k: string; onPick: (t: One) => void }) {
  return (
    <div className="as-grid" role="group" aria-label={label}>
      {of.map((t, i) => {
        const mark = t.id === best ? 'Same length' : '';
        return (
          <button key={t.id} type="button" className="as-pick" data-k={`as-${k}-${t.id}`} aria-label={[`${i < 9 ? `${i + 1}: ` : ''}${t.name}`, t.kind === 'series' ? 'series' : 'movie', t.year, mark].filter(Boolean).join(', ')} onClick={() => onPick(t)}>
            <Poster id={t.id} title={t.name} quiet none={t.none} />
            <b>{t.name}</b><small>{[t.year, t.kind === 'series' && 'series'].filter(Boolean).join(', ')}</small>
            {mark ? <small className="as-mark"><Icon name="check" />{mark}</small> : t.here && <small>In the library</small>}
            {i < 9 && <kbd aria-hidden="true">{i + 1}</kbd>}
          </button>
        );
      })}
    </div>
  );
}

/** What isn't a film or a series can stay out, one by one or the whole folder. */
export function Outs({ q, act }: { q: Ask; act: Act }) {
  if (q.c) return <Group>{q.mode === 'more' ? null : q.c.byHand ? <Row icon="close" title="Leave it alone" sub={`It stays in ${q.c.app ?? 'its folder'}, and movo stops asking`} chevron={false} onClick={act.alone} /> : <Row icon="trash" title="Remove it" sub="movo looks for another release, or stops looking" onClick={act.remove} />}</Group>;
  if (q.f!.was) return null;
  const some = q.files > 1, l = q.f!.leave, one = <Row key="one" icon="close" title={some ? `Leave these ${q.files} files out` : 'Leave this file out'} sub={some ? "movo doesn't show them and stops asking. They stay where they are" : "movo doesn't show it and stops asking. It stays where it is"} chevron={false} onClick={act.out} />;
  const folder = l && <Row key="all" icon="folder" title={`Leave everything in ${l.name} out`} sub={`${many(l.files, 'file')} now, and new ones later. You can take it back in Settings, Folders`} chevron={false} onClick={act.folder} />;
  return <Group head="Not a movie or a series?">{q.mode === 'what' && some ? [folder, one] : [one, folder]}</Group>;
}
