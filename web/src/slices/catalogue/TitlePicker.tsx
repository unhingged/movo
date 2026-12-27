import { useState } from 'react';
import { problem } from '../../api/client';
import type { TitleCard, TitleKind } from '../../api/types';
import { Field, Icon, Note, Poster } from '../../kit';
import { useSearch, useSettled } from './api';
import { kindOf } from './pieces';
import './catalogue.css';

interface TitlePickerProps {
  /** Only movies, or only series. */
  kind?: TitleKind;
  /** The chosen title. */
  value: TitleCard | null;
  onChange: (title: TitleCard | null) => void;
  /** What to offer before anybody has typed. */
  guesses?: TitleCard[];
  /** A sentence under the list. */
  foot?: string;
  /** Only the year under a name, where the kind is clear. */
  short?: boolean;
}

/** Search for a title and choose it. Goes in a Sheet, whose main button then does something with it. */
export function TitlePicker({ kind, value, onChange, guesses = [], foot, short }: TitlePickerProps) {
  const [text, setText] = useState(''), q = useSettled(text), found = useSearch(q, kind);
  const list = q ? (found.data?.titles ?? []).slice(0, 5) : guesses, late = !!q && found.isFetching && !found.data;
  const type = (t: string) => { setText(t); onChange(null); };
  return (
    <>
      <Field label="Search for the title" value={text} onChange={type} type="search" hint="Movie or series" />
      {q && found.error ? <Note tone="need" title="The search didn't work">{problem(found.error)}</Note> : list.length ? (
        <section className="group">
          <h2>{q ? 'Matches' : 'Best guesses'}</h2>
          <div className="rows" role="radiogroup" aria-label="Title">
            {list.map((t, i) => {
              const on = value?.id === t.id;
              return (
                <button key={t.id} type="button" className="row" data-k={t.id} role="radio" aria-checked={on} tabIndex={on || (!value && !i) ? 0 : -1} onClick={() => onChange(t)} onKeyDown={arrows}>
                  <span className={`me-tick round ${on ? 'on' : ''}`}>{on && <Icon name="check" />}</span>
                  <Poster id={t.id} title={t.name} size="s" quiet none={!t.hasPoster} />
                  <span className="body"><b>{t.name}</b><small>{[!short && kindOf(t.kind), t.year, (t.standing.kind === 'here' || t.standing.kind === 'part') && 'already in the library'].filter(Boolean).join(', ')}</small></span>
                </button>
              );
            })}
          </div>
          {foot && <p className="foot">{foot}</p>}
        </section>
      ) : <p className="me-text" role="status">{late ? 'Looking for it' : q ? 'No title has this name.' : 'Type a few letters of its name.'}</p>}
    </>
  );
}

/** In a group of choices the arrow keys go from one to the next, and choose it. */
export function arrows(e: React.KeyboardEvent<HTMLElement>) {
  const way = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (!way) return;
  e.preventDefault();
  const all = [...e.currentTarget.parentElement!.querySelectorAll<HTMLElement>('[role="radio"]')], next = all[(all.indexOf(e.currentTarget) + way + all.length) % all.length];
  next?.focus();
  next?.click();
}

export default TitlePicker;
