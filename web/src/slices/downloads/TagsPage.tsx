import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/client';
import type { RuleView, Settled, StraysView, TagsView, TitleKind } from '../../api/types';
import { Button, Code, Group, Icon, Load, many, Note, Page, Row, Sheet, Slot, Toggle } from '../../kit';
import { answered, at, parts, said, useSaid, useTags, useTagsChange } from './api';
import { Asking } from '../asks/Asking';
import { Small } from './pieces';
import { RuleSheet } from './RuleSheet';

const ALL: Record<TitleKind, string> = { movie: 'movies', series: 'series' };

export default function TagsPage() {
  const q = useTags(), [rule, setRule] = useState<RuleView | null>(), [old, setOld] = useState<string>();
  // Titles that still lie elsewhere are asked about right after a rule is saved
  const saved = async (folderId: string) => {
    const some = (await q.refetch()).data?.rules.find((r) => r.folderId === folderId)?.elsewhere;
    setRule(undefined);
    if (some) setOld(folderId);
    return !!some;
  };
  const moving = q.data?.rules.find((r) => r.folderId === old);
  return (
    <Page title="Tags and folders" tools={<Button main icon="plus" onClick={() => setRule(null)}>Add a rule</Button>}>
      <p className="soft fi-lead">movo tags every download by itself. A rule gives a tag its own folder. Jellyfin can show that folder as a library of its own, for example for the kids.</p>
      <Load of={q}>{(v) => <Rules of={v} open={setRule} move={setOld} />}</Load>
      {rule !== undefined && q.data && <RuleSheet rule={rule} view={q.data} onSaved={saved} onClose={() => setRule(undefined)} />}
      {moving && <OldSheet of={moving} onClose={() => setOld(undefined)} />}
    </Page>
  );
}

function Rules({ of: v, open, move }: { of: TagsView; open: (r: RuleView) => void; move: (folderId: string) => void }) {
  const change = useTagsChange(), upper = (change.isPending ? change.variables.upperWins : null) ?? v.upperWins, [folder, setFolder] = useState<string | null>();
  const block = (kind: TitleKind, head: string) => {
    const rules = v.rules.filter((r) => r.kind === kind), rest = v.folders.find((f) => f.kind === kind && !f.tag);
    const swap = (r: RuleView, by: number) => {
      const order = v.rules.map((x) => x.folderId), a = order.indexOf(r.folderId), b = order.indexOf(rules[rules.indexOf(r) + by]!.folderId);
      [order[a], order[b]] = [order[b]!, order[a]!];
      change.mutate({ order });
    };
    return (
      <Group head={head}>
        {rules.map((r, i) => (
          <div key={r.folderId} className="row fi-rule" data-k={r.folderId}>
            <button type="button" onClick={() => open(r)}><span className="glyph"><Icon name="tag" /></span><span className="body"><b>{r.says} go to <Code>{r.path}</Code></b><small>{fits(r)}</small></span></button>
            <span className="fi-acts">
              {r.elsewhere > 0 && <Button label={`Move ${many(r.elsewhere, 'title')} to ${r.path}`} onClick={() => move(r.folderId)}>Move {r.elsewhere}</Button>}
              {rules.length > 1 && <><Button round className="fi-up" icon="down" label={`Move ${r.says} up`} disabled={!i || change.isPending} onClick={() => swap(r, -1)} /><Button round icon="down" label={`Move ${r.says} down`} disabled={i === rules.length - 1 || change.isPending} onClick={() => swap(r, 1)} /></>}
            </span>
          </div>
        ))}
        {rest ? <Row icon={kind === 'series' ? 'tv' : 'film'} title={<>{rules.length ? 'All other' : 'All'} {ALL[kind]} go to <Code>{rest.path}</Code></>} onClick={() => setFolder(rest.id)} />
          : <Row icon="plus" title={`No folder for ${rules.length ? 'other ' : ''}${ALL[kind]} yet`} sub="Add one, so movo knows where they go" onClick={() => setFolder(null)} />}
      </Group>
    );
  };
  return (
    <>
      {block('movie', 'Movies')}
      {block('series', 'Series')}
      {(['movie', 'series'] as const).some((k) => v.rules.filter((r) => r.kind === k).length > 1) && <Group><Row title="The upper rule wins" sub="When a title fits two rules. Off: movo asks" trail={<Toggle on={upper} label="The upper rule wins" onChange={(upperWins) => change.mutate({ upperWins })} />} /></Group>}
      <Asking />
      <Group head="Tags movo gives" foot="qBittorrent shows the same tags. SABnzbd only has categories, so there movo keeps the tags itself.">
        {v.tags.map((t) => <Row key={t.tag} title={t.name} sub={t.from} trail={t.tag !== 'language' && <span className="num">{t.titles}</span>} />)}
      </Group>
      {folder !== undefined && <Slot name="library-folder" id={folder} onClose={() => setFolder(undefined)} />}
    </>
  );
}

const fits = ({ fits: n, shared: two, elsewhere }: RuleView) => [
  n ? `${many(n, 'title')} in the library ${n === 1 ? 'fits' : 'fit'}` : 'Nothing in the library fits yet',
  two > 0 && `Another rule wants ${two < n ? `${two} of them` : n === 1 ? 'it' : 'them'} too`, elsewhere > 0 && `${elsewhere} still elsewhere`,
].filter(Boolean).join('. ');

/** Old titles only move when somebody says so. */
function OldSheet({ of: r, onClose }: { of: RuleView; onClose: () => void }) {
  const q = useQuery({ queryKey: ['library', 'tags', 'strays', r.folderId], queryFn: () => api<StraysView>('GET', `/tags/${at(r.folderId)}/strays`), staleTime: 0 }), n = q.data?.count ?? r.elsewhere, say = useSaid();
  const go = useMutation({ mutationFn: () => api<Settled>('POST', `/tags/${at(r.folderId)}/move`), onSuccess: async (s) => { onClose(); say(s, `${many(s.here, 'title')} moved to ${r.path}`, `movo moves ${many(s.here + s.coming, 'title')} to ${r.path}`); await answered(); } });
  const [title, text] = go.error ? parts(said(go.error)!) : [];
  return (
    <Sheet title="Move the ones you have too?" cancel="Leave them" onClose={onClose} main={n ? { label: `Move ${many(n, 'title')}`, busy: go.isPending, onClick: () => go.mutate() } : undefined}>
      {title && <Note tone="fail" title={title}>{text}</Note>}
      {n ? (
        <>
          <p className="soft fi-gap">New ones go to {r.path} from now on. {n === 1 ? 'This one is' : 'These are'} still in another folder.</p>
          <Load of={q}>{(s) => <Group foot={`${s.count > s.first.length ? `And ${s.count - s.first.length} more. ` : ''}movo tells Jellyfin, so nobody loses their place in a series.`}>{s.first.map((x) => <Row key={x.title.id} img={<Small of={x.title} />} title={x.title.name} sub={x.path} />)}</Group>}</Load>
        </>
      ) : <Note tone="ready" title="All of them are there" />}
    </Sheet>
  );
}
