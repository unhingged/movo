import { useState } from 'react';
import { Icon, Poster, Sheet } from '../../kit';
import { last, type Ask } from './model';

/** Yes to all the clear ones. Everything is in the list first, and each can be taken out. */
export function ClearSheet({ of, onClose, onYes }: { of: Ask[]; onClose: () => void; onYes: (some: Ask[]) => void }) {
  const [off, setOff] = useState<string[]>([]), some = of.filter((q) => !off.includes(q.id));
  return (
    <Sheet title="The clear ones" onClose={onClose} main={{ label: some.length === 1 ? 'Yes to this one' : `Yes to ${some.length === of.length ? 'all ' : ''}${some.length}`, disabled: !some.length, onClick: () => onYes(some) }}>
      <p className="soft as-gap">The name fits, and nothing speaks against it. Take out what looks wrong.</p>
      <div className="rows as-list">
        {of.map((q) => {
          const on = !off.includes(q.id), t = q.title!;
          return (
            <button key={q.id} type="button" className="row" role="checkbox" aria-checked={on} data-k={`cl-${q.id}`} onClick={() => setOff(on ? [...off, q.id] : off.filter((x) => x !== q.id))}>
              <span className={`as-tick ${on ? 'on' : ''}`}>{on && <Icon name="check" />}</span>
              <Poster id={t.id} title={t.name} size="s" quiet none={t.none} />
              <span className="body"><b>{t.name} <span className="soft">{t.year}</span></b><small className="mono">{last(q.file)}{q.files > 1 && ` and ${q.files - 1} more`}</small></span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
