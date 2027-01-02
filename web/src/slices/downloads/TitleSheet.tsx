import { useState, type ReactNode } from 'react';
import type { TitleCard, TitleRef } from '../../api/types';
import { Code, Field, Group, Icon, Note, Poster, Row, Sheet } from '../../kit';
import { useSearch, useSettled } from '../catalogue/api';
import { kindOf } from './api';

/** Which title a download or something in the library really is. One press picks it. first: what movo took it for. held: a title that is in the library, so another one that is there too can't be meant. */
export function TitleSheet({ first, now, file, held, onPick, onClose }: { first: TitleRef; now: string; file?: string; held?: boolean; onPick: (id: string) => void; onClose: () => void }) {
  const [text, setText] = useState(''), [q, setQ] = useSettled(text), found = useSearch(q || first.name), cards = (found.data?.titles ?? []).filter((t) => q || t.id !== first.id).slice(0, q ? 6 : 5);
  const row = (t: TitleRef, poster: boolean, card?: TitleCard) => {
    const taken = held && t.id !== first.id && (card?.standing.kind === 'here' || card?.standing.kind === 'part'), trail: ReactNode = t.id === now ? <Icon name="check" label="Chosen" /> : taken && 'Already here';
    return <Row key={t.id} img={<Poster id={t.id} title={t.name} size="s" quiet none={!poster} />} title={t.name} sub={kindOf(t)} trail={trail} chevron={false} onClick={taken ? undefined : () => onPick(t.id)} />;
  };
  const rows = [...(!q && first.id ? [row(first, true)] : []), ...cards.map((t) => row(t, t.hasPoster, t))];
  return (
    <Sheet title="Which title is it?" cancel="Cancel" onClose={onClose}>
      {file && <p className="fi-gap"><Code>{file}</Code></p>}
      <Field label="Search" value={text} onChange={setText} onEnter={setQ} hint="Movie or series" />
      {q && found.error ? <Note tone="need" title="The search didn't work">{found.error.message}</Note>
        : rows.length ? <Group head={q ? 'Found' : 'Maybe one of these'}>{rows}</Group>
          : q && !found.isFetching && <p className="soft fi-gap">No title has this name. Check the spelling, or try the original title.</p>}
    </Sheet>
  );
}
