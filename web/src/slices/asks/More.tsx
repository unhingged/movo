import { useState } from 'react';
import type { CheckView } from '../../api/types';
import { Group, Icon, many, Note, Row, type IconName } from '../../kit';
import { problem, size, useCheckChange } from '../downloads/api';
import { TagsAndFolder } from '../downloads/pieces';
import type { Ask } from './model';
import { Outs, type Act } from './answers';

const KIND: Record<string, [icon: IconName, says: string]> = { video: ['film', ''], subtitles: ['list', 'Subtitles'], extra: ['film', 'Goes to its extras folder, where Jellyfin shows it as an extra'], program: ['stop', 'A program. movo never opens it'], archive: ['file', "Packed. movo can't unpack it"], junk: ['file', 'Stays where it is'] };

/** Everything somebody rarely needs, one press away: tags, folder, the files inside, and the ways out. */
export function More({ q, open, act }: { q: Ask; open: boolean; act: Act }) {
  if (q.f?.was) return null;
  return (
    <section className="as-more">
      <button type="button" className="as-fold" aria-expanded={open} onClick={act.more}><Icon name="down" /><span>More</span></button>
      {open && (
        <div data-k={`more-${q.id}`}>
          {q.c && q.c.canFile && <Tags of={q.c} />}
          {q.c && q.mode !== 'is' && q.mode !== 'more' && q.c.files.some((f) => f.kind === 'video') && <Group><Row icon="search" title="It's another title" sub="Find the right one" chevron={false} onClick={act.no} /></Group>}
          <Inside key={q.id} of={q.c ? q.c.files.map((f) => ({ name: f.name, icon: KIND[f.kind]?.[0] ?? 'file', sub: f.kind === 'subtitles' ? 'Subtitles' : [size(f.size), KIND[f.kind]?.[1]].filter(Boolean).join('. '), odd: !['video', 'subtitles'].includes(f.kind) })) : q.f!.inside.map((f) => ({ name: f.name, icon: 'film', sub: size(f.size), odd: false }))} total={q.c ? q.c.files.length : q.files} />
          {q.f?.together && <Group><Row icon="list" title="Ask about them one by one" sub="When they aren't the same after all" chevron={false} onClick={act.apart} /></Group>}
          {q.mode !== 'what' && <Outs q={q} act={act} />}
        </div>
      )}
    </section>
  );
}

function Tags({ of: c }: { of: CheckView }) {
  const change = useCheckChange(c.id), [want, setWant] = useState<string[]>();
  // The switch moves at once, and the next one builds on it, whatever the page loads meanwhile
  const now = change.isPending && want ? c.tags.map((x) => ({ ...x, on: want.includes(x.tag) })) : c.tags;
  return <>{problem(change.error) && <Note tone="fail" title={problem(change.error)} />}<TagsAndFolder tags={now} folders={c.rules.length > 1 ? [] : c.folders} folderId={c.folderId} byTags={c.byTags} onTags={(tags) => { setWant(tags); change.mutate({ tags }); }} onFolder={(folderId) => change.mutate({ folderId })} /></>;
}

function Inside({ of, total }: { of: { name: string; icon: IconName; sub: string; odd: boolean }[]; total: number }) {
  const [all, setAll] = useState(false), few = of.length > 5 && !all;
  if (!of.length) return null;
  // Whatever is odd shows without asking
  const shown = few ? [...of.slice(0, 5), ...of.slice(5).filter((f) => f.odd).slice(0, 4)] : of;
  return (
    <Group head={many(total, 'file')} foot={all && total > of.length ? `And ${total - of.length} more.` : undefined}>
      {shown.map((f, i) => <Row key={`${i}${f.name}`} icon={f.icon} title={<span className="fi-file">{f.name}</span>} sub={f.sub} />)}
      {of.length > 5 && <Row title={few ? `Show all ${of.length} files` : 'Show fewer'} chevron={false} onClick={() => setAll(!all)} />}
    </Group>
  );
}
