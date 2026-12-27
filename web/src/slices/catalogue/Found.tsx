import { usePerson } from '../../api/me';
import type { TitleCard } from '../../api/types';
import { Button, Empty, Face, Group, list, many, Poster, Row } from '../../kit';
import { useMaker, useSearch } from './api';
import { FromDatabase, kindOf, Old, StandingTag } from './pieces';

const key = (person: string) => `movo.searches.${person}`;

/** The last searches stay in this browser. They are nobody else's business. */
export function recent(person: string): string[] {
  try { return (JSON.parse(localStorage.getItem(key(person)) ?? '[]') as string[]).slice(0, 6); } catch { return []; }
}
export function remember(person: string, text: string) {
  const q = text.trim();
  if (q) save(person, [q, ...recent(person).filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 6));
}
export function save(person: string, all: string[]) {
  try { localStorage.setItem(key(person), JSON.stringify(all)); } catch { /* Without storage nothing is remembered */ }
}

/** What fits the words. Person is the one somebody pressed: two people can have the same name. */
export function Found({ q, person, onText }: { q: string; person: string | null; onText: (text: string, person?: number) => void }) {
  const me = usePerson(), search = useSearch(person ? '' : q), made = useMaker(person);
  const line = (t: TitleCard, by?: string[]) => (
    <Row key={t.id} className="me-req" img={<Poster id={t.id} title={t.name} size="s" quiet none={!t.hasPoster} />} title={t.name} sub={[kindOf(t.kind), t.year, by && `with ${list(by)}`].filter(Boolean).join(', ')} trail={<StandingTag of={t.standing} />} to={`/title/${t.id}`} onClick={() => remember(me.id, q)} />
  );
  const none = <Empty icon="search" title={`Nothing matches "${q}"`} action={<Button onClick={() => onText('')}>Clear the search</Button>}>Check the spelling, or try one word of the title or a name.</Empty>;

  if (person) return <FromDatabase of={made}>{(m) => (m.titles.length ? <div className="me-found"><Group head={`With ${m.name}`}>{m.titles.map((t) => line(t, [m.name]))}</Group></div> : none)}</FromDatabase>;
  return (
    <FromDatabase of={search}>
      {(s) => (!s.titles.length && !s.people.length ? none : (
        <div className="me-found">
          <Old since={s.oldSince} />
          {s.titles.length > 0 && <Group head="Titles">{s.titles.map((t) => line(t))}</Group>}
          {s.people.length > 0 && !s.exactly && <Group head="People">{s.people.map((p) => <Row key={p.id} img={<Face of={{ id: String(p.id), name: p.name }} />} title={p.name} sub={p.titles != null && many(p.titles, 'title')} onClick={() => onText(p.name, p.id)} />)}</Group>}
          {s.with.length > 0 && <Group head={s.exactly ? `With ${s.exactly}` : 'With them in it'}>{s.with.map((w) => line(w.title, w.names))}</Group>}
        </div>
      ))}
    </FromDatabase>
  );
}
