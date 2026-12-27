import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/client';
import type { FitsView, FolderList, LibraryFolderView, RuleView, TagsView, TitleKind } from '../../api/types';
import { Button, Group, Icon, many, Note, Poster, Row, Seg, Sheet, useToast } from '../../kit';
import { useFolders } from '../catalogue/api';
import { FolderPicker } from '../catalogue/FolderPicker';
import { arrows } from '../catalogue/TitlePicker';
import { above, parts, said, spot, usePlace, usePlaces } from './api';

const RULES: Record<string, { name: string; folder: string; says: [movies: string, series: string] }> = {
  kids: { name: 'Kids', folder: 'Kids', says: ['Kids movies', 'Kids series'] }, animation: { name: 'Animation', folder: 'Animation', says: ['Animated movies', 'Animated series'] }, documentary: { name: 'Documentary', folder: 'Documentaries', says: ['Documentaries', 'Documentary series'] },
  '4k': { name: '4K', folder: '4K', says: ['4K movies', '4K series'] }, hdr: { name: 'HDR', folder: 'HDR', says: ['HDR movies', 'HDR series'] }, hungarian: { name: 'Hungarian', folder: 'Hungarian', says: ['Movies in Hungarian', 'Series in Hungarian'] },
};
const slash = (path: string) => (path.includes('\\') ? '\\' : '/'), last = (path: string) => path.slice(path.lastIndexOf(slash(path)) + 1);
const inside = (path: string, folder: string) => path === folder || path.startsWith(folder.endsWith(slash(folder)) ? folder : folder + slash(folder));

/** A rule is a library folder that asks for a tag. Null: a new one. onSaved says whether another sheet follows. */
export function RuleSheet({ rule, view: v, onSaved, onClose }: { rule: RuleView | null; view: TagsView; onSaved: (folderId: string) => Promise<boolean>; onClose: () => void }) {
  const [kind, setKind] = useState<TitleKind>(rule?.kind ?? 'movie'), [tag, setTag] = useState(rule?.tag ?? Object.keys(RULES).find((k) => !v.rules.some((r) => r.kind === 'movie' && r.tag === k)) ?? 'kids');
  const [own, setOwn] = useState(rule?.path ?? null), [picking, setPicking] = useState(false), [found, setFound] = useState<FolderList | null>(null), toast = useToast(), folders = useFolders().data, places = usePlaces().data;
  const restOf = (k: TitleKind) => v.folders.find((f) => f.kind === k && !f.tag), base = (restOf(kind) ?? v.folders[0])?.path, path = own ?? (base ? above(base).replace(/[\\/]$/, '') + slash(base) + RULES[tag]!.folder + (kind === 'series' ? ' series' : '') : '');
  const here = usePlace(path), there = usePlace(found?.path ?? ''), says = (t: string, k: TitleKind) => RULES[t]?.says[k === 'series' ? 1 : 0] ?? t, done = places?.finished.path;
  const fits = useQuery({ queryKey: ['library', 'tags', 'fits', kind, tag, rule?.folderId], queryFn: () => api<FitsView>('GET', `/tags/fits?kind=${kind}&tag=${encodeURIComponent(tag)}&but=${rule?.folderId ?? ''}`), placeholderData: keepPreviousData }).data;

  const twin = v.rules.find((r) => r.kind === kind && r.tag === tag && r.folderId !== rule?.folderId), taken = v.folders.find((f) => f.path === path && f.id !== rule?.folderId);
  const bad = twin ? `${twin.says} already go to ${twin.path}. Change that rule instead.` : taken?.tag ? `${taken.says} go here already. Choose another folder.` : taken && (taken === restOf(taken.kind) || taken.kind !== kind) ? 'Everything without a rule goes here. Choose another folder.' : done && (inside(done, path) || inside(path, done)) ? 'Downloads are kept here. Choose another folder.' : '';
  const same = rule && rule.path === path && rule.tag === tag && rule.kind === kind, body = { path, kind, tag }, put = (id: string, b: object) => api<LibraryFolderView>('PUT', `/library/folders/${id}`, b);

  const save = useMutation({
    mutationFn: async () => {
      if (here && !here.there) await api('POST', '/folders', { in: above(path), name: last(path) });
      if (!rule) return taken ? put(taken.id, body) : api<LibraryFolderView>('POST', '/library/folders', body);
      const old = folders?.find((f) => f.id === rule.folderId);
      if (path === rule.path || !old?.titles || old.state === 'gone') return put(rule.folderId, body);
      // Titles stay where they are. So the old folder stays in the library without a rule, and the new one takes the rule's place
      const next = taken ? await put(taken.id, body) : await api<LibraryFolderView>('POST', '/library/folders', body);
      await api('PATCH', '/tags', { upperWins: null, ask: null, order: v.rules.flatMap((r) => (r.folderId === rule.folderId ? [next.id, r.folderId] : [r.folderId])) });
      await put(rule.folderId, { path: rule.path, kind: rule.kind, tag: null });
      return next;
    },
    onSuccess: async (f) => { if (!await onSaved(f.id)) toast(`${says(tag, kind)} go to ${path}`); },
  });
  const drop = useMutation({
    // Its place among the rules is kept first, so that it doesn't become the folder for everything else
    mutationFn: async () => { await api('PATCH', '/tags', { upperWins: null, ask: null, order: v.rules.map((r) => r.folderId) }); await put(rule!.folderId, { path: rule!.path, kind: rule!.kind, tag: null }); },
    onSuccess: () => { onClose(); toast('Rule removed. Its files stay where they are.', () => void put(rule!.folderId, { path: rule!.path, kind: rule!.kind, tag: rule!.tag }).catch((e: Error) => toast(e.message))); },
  });

  if (picking) return (
    <Sheet title="Choose a folder" onClose={onClose} main={{ label: 'Use this folder', disabled: !found || !found.canWrite, onClick: () => { setOwn(found!.path); save.reset(); setPicking(false); } }}>
      <FolderPicker bare start={here?.there ? above(path) : base ? above(base) : undefined} onChange={setFound} says={(p) => { const f = v.folders.find((x) => x.path === p); return f ? f.says ?? `All other ${f.kind === 'movie' ? 'movies' : 'series'}` : p === done ? 'Finished downloads wait here' : undefined; }}>
        {found && !found.folders.length && found.canWrite && there && <p className="soft fi-gap">{spot(there)}</p>}
      </FolderPicker>
    </Sheet>
  );
  const n = fits?.count ?? 0, error = save.error ?? drop.error, [title, text] = error ? parts(said(error)!) : [];
  return (
    <Sheet title={rule ? 'Rule' : 'Add a rule'} onClose={onClose} main={{ label: rule ? 'Save' : 'Add', busy: save.isPending, disabled: !!same || !!bad || !path || !here, onClick: () => save.mutate() }}>
      <div className="fi-gap"><Seg label="Movies or series" value={kind} items={[['movie', 'Movies'], ['series', 'Series']]} onChange={setKind} /></div>
      <div className="fi-sws fi-gap" role="radiogroup" aria-label="Tag">
        {Object.entries(RULES).map(([k, r]) => <button key={k} type="button" className="fi-sw" role="radio" aria-checked={tag === k} tabIndex={tag === k ? 0 : -1} onKeyDown={arrows} onClick={() => setTag(k)}><Icon name={tag === k ? 'check' : 'tag'} /><span>{r.name}</span></button>)}
      </div>
      <p className="fi-say"><b>{says(tag, kind)}</b> go to</p>
      <Group><Row icon="folder" title={path || 'No folder yet'} sub={here ? (here.there ? spot(here) : 'New. movo makes it') : undefined} trail={<Button onClick={() => setPicking(true)}>Change</Button>} /></Group>
      {bad && <Note tone="need" title="This doesn't work yet">{bad}</Note>}
      {title && <Note tone="fail" title={title}>{text}</Note>}
      <section className="group">
        <h2>{n ? `${many(n, 'title')} in the library ${n === 1 ? 'fits' : 'fit'}` : 'Nothing in the library fits yet'}</h2>
        {n > 0 && <div className="fi-strip">{fits!.first.map((t) => <span key={t.id}><Poster id={t.id} title={t.name} size="s" /></span>)}{n > 7 && <b>+{n - 7}</b>}</div>}
        <p className="fi-foot">{fits && fits.shared > 0 && `${fits.shared === n ? 'Another rule wants them too' : `Another rule wants ${fits.shared} of them too`}${v.upperWins ? ', and the upper one wins' : ', so movo will ask'}. `}The rule is for new downloads. Titles you have stay where they are, unless you say so in the next step.</p>
      </section>
      {rule && <Button danger icon="trash" busy={drop.isPending} onClick={() => drop.mutate()}>Remove this rule</Button>}
    </Sheet>
  );
}
