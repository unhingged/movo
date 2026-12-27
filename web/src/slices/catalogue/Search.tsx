import { useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { usePerson } from '../../api/me';
import { Button, Empty, Group, Page, Row, useToast } from '../../kit';
import { useSettled } from './api';
import { Found, recent, remember, save } from './Found';
import { Find } from './pieces';
import './catalogue.css';

export default function Search() {
  const [params, setParams] = useSearchParams(), me = usePerson(), toast = useToast(), input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(params.get('q') ?? ''), q = useSettled(text), [past, setPast] = useState(() => recent(me.id));
  // Whoever pressed the field on Discover goes on typing here. A name on a title page only leads here
  const typing = !!(useLocation().state as { typing?: boolean } | null)?.typing;
  const type = (v: string, person?: number) => { setText(v); setParams(v.trim() ? { q: v.trim(), ...(person ? { person: String(person) } : {}) } : {}, { replace: true }); setPast(recent(me.id)); };
  const press = (v: string, person?: number) => { type(v, person); input.current?.focus(); };
  const keep = (list: string[]) => { save(me.id, list); setPast(list); };

  return (
    <Page title="Search" tools={<Find input={input} value={text} onChange={type} onEnter={() => remember(me.id, text)} autoFocus={typing} />}>
      {q ? <Found q={q} person={params.get('person')} onText={press} /> : past.length ? (
        <div className="me-found">
          <Group head="Recent searches">{past.map((p) => <Row key={p} icon="clock" title={p} chevron={false} onClick={() => press(p)} />)}</Group>
          <Button onClick={() => { keep([]); toast('Recent searches cleared', () => keep(past)); }}>Clear recent searches</Button>
        </div>
      ) : <Empty icon="search" title="Search for anything">Type a title, an actor or a director. It doesn't have to be in the library.</Empty>}
    </Page>
  );
}
