import { useState, type KeyboardEvent } from 'react';
import { problem } from '../../api/client';
import { usePerson } from '../../api/me';
import { Face, Icon, Note, Sheet, useToast } from '../../kit';
import { REGULARS } from '../../kit/regulars';
import { usePicture, useTaken } from './api';
import './people.css';

const LETTER = 'letter', ALL = [...REGULARS.keys(), LETTER];

/** "Owl", or "The letter N". */
export const nameOf = (picture: string | null | undefined, p: { name: string }) => REGULARS.get(picture ?? '')?.name ?? `The letter ${[...p.name][0]}`;
export const wrongPicture = (error: unknown) => problem(error, 'picture') ?? problem(error);

/** Each picture belongs to one person here. A taken one stays in the grid and says whose it is. The letter is never taken. */
export function PictureSheet({ picture: { is, save }, onClose }: { picture: ReturnType<typeof usePicture>; onClose: () => void }) {
  const me = usePerson(), taken = new Map(useTaken().map((t) => [t.picture, t.person.name])), toast = useToast(), [at, setAt] = useState<string>(), wrong = wrongPicture(save.error);
  // One that only a newer movo knows is shown as the letter, but it isn't the letter that was chosen
  const on = is ?? LETTER, stop = at ?? (ALL.includes(on) ? on : ALL[0]);
  const press = (id: string) => { const by = taken.get(id); if (by) toast(`${by} has this one`); else if (id !== on) save.mutate(id === LETTER ? null : id); };
  // Every press counts at once, so the arrows only move. The group is one stop for Tab, where somebody is or else on what is chosen
  const move = (e: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')], i = all.indexOf(e.target as HTMLElement);
    if (!by || i < 0) return;
    e.preventDefault();
    all[(i + by + all.length) % all.length]!.focus();
  };
  const radio = (id: string) => ({ type: 'button', role: 'radio', 'aria-checked': id === on, tabIndex: id === stop ? 0 : -1, 'data-k': `av-${id}`, onFocus: () => setAt(id), onClick: () => press(id) }) as const;
  return (
    <Sheet title="Picture" onClose={() => { if (save.isError) save.reset(); onClose(); }}>
      <div className="av-now"><Face of={{ ...me, picture: is }} /><div><b aria-live="polite">{nameOf(is, me)}</b><p>Everybody in this movo sees it.</p></div></div>
      {wrong && <Note tone="fail" title={wrong} />}
      <div className="av-all" role="radiogroup" aria-label="Picture" onKeyDown={move} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setAt(undefined); }}>
        <div className="av-grid">
          {[...REGULARS.values()].map(({ id, name }) => {
            const by = taken.get(id);
            return <button key={id} {...radio(id)} className={by ? 'av-one gone' : 'av-one'} aria-disabled={!!by || undefined} aria-label={by ? `${name}. ${by} has this one` : name}><Face of={{ id, name, picture: id }} /><i className="av-tick"><Icon name="check" /></i>{by && <small>{by}</small>}</button>;
          })}
        </div>
        <div className="rows" data-k="av-own">
          <button {...radio(LETTER)} className="row av-letter"><Face of={{ ...me, picture: null }} /><span className="body"><b>Only the letter</b><small>{[...me.name][0]}, on a colour of your own</small></span><i className="av-tick"><Icon name="check" /></i></button>
        </div>
      </div>
    </Sheet>
  );
}
