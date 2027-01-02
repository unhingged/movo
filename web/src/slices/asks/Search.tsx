import { useState } from 'react';
import { Field, many, Note } from '../../kit';
import { problem } from '../../api/client';
import { useTyped } from '../catalogue/api';
import { card, type Ask, type One } from './model';
import { Picks } from './answers';

/** Finds the right title. It starts with what movo read in the name, so the right one is often there before anybody has typed. */
export function Search({ q, no, onPick }: { q: Ask; no: boolean; onPick: (t: One) => void }) {
  const { name, year, season } = q.read, [text, setText] = useState([name, year, season !== null && `season ${season}`].filter(Boolean).join(' ')), { words, setWords, found, fresh } = useTyped(text, q.f?.kind), s = found.data;
  // The ones somebody just said no to aren't offered again
  const not = q.f?.was ? [q.f.was] : no ? (q.mode === 'which' ? q.titles : q.title ? [q.title] : []).map((t) => t.id) : [], all = (s?.titles.length ? s.titles : s?.near ?? []).filter((t) => !not.includes(t.id)).slice(0, 6).map(card), nearest = !s?.titles.length && all.length > 0;
  const heard = !words ? 'Type a title. A year or a season helps.' : !s || found.isPlaceholderData ? 'Looking in the movie database' : nearest ? `Nothing matches "${words}". The nearest titles` : !all.length ? `Nothing ${no ? 'else ' : ''}is called "${words}". Check the spelling, or try the original title.`
    : s.instead ? <>Showing results for <b>{s.instead}</b></> : s.meant ? <>{many(all.length, 'title')}. Did you mean <button type="button" className="as-link" onClick={() => setText(s.meant!)}>{s.meant}</button>?</> : `${many(all.length, 'title')}${s.called ? `. Also called ${s.called}` : ''}`;
  return (
    <div className="as-seek" data-k={`seek-${q.id}`} data-no={no || undefined}>
      <Field label="Search for the title" value={text} onChange={setText} onEnter={(now) => { if (!fresh) setWords(now); else if (words && all[0]) onPick(all[0]); }} hint="Movie or series" mode="search" />
      {found.error && words ? <Note tone="need" title="The search didn't work">{problem(found.error)}</Note> : <><p className="as-heard" role="status">{heard}</p>{words && all.length > 0 && <Picks of={all} label="Titles" k={q.id} onPick={onPick} />}</>}
    </div>
  );
}
