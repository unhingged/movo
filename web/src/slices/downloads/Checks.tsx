import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../../api/client';
import type { CheckFile, CheckView, CheckWhen, Settled } from '../../api/types';
import { Button, Group, Icon, list, Load, many, Note, Page, Poster, Row, Seg, Toggle, type IconName } from '../../kit';
import { answered, at, kindOf, parts, said, size, useCheckChange, useChecks, useDownloads, useSaid, useTags, useTagsChange, yes } from './api';
import { Filed } from './Downloads';
import { Calm, Choices, Goes, Small, TagsAndFolder } from './pieces';
import { RemoveSheet } from './RemoveSheet';
import { TitleSheet } from './TitleSheet';

export default function Checks() {
  const q = useChecks();
  return <Page title="Is this right?"><Load of={q}>{(all) => <Queue of={all} />}</Load></Page>;
}

const top = () => document.querySelector('.web-shell main')?.scrollTo({ top: 0 });

function Queue({ of: all }: { of: CheckView[] }) {
  const [params, go] = useSearchParams(), c = all.find((x) => x.id === params.get('id')) ?? all[0], clear = all.filter((x) => x.sure && x.canFile), say = useSaid(), filed = useDownloads();
  const next = () => { go({}, { replace: true }); top(); };
  const both = useMutation({
    mutationFn: async () => {
      const done: Settled = { here: 0, coming: 0, undo: [], stayed: null, folder: null };
      for (const x of clear) {
        const s = await yes(x.id);
        Object.assign(done, { here: done.here + s.here, coming: done.coming + s.coming, undo: [...done.undo, ...s.undo], stayed: done.stayed ?? s.stayed });
      }
      return done;
    },
    onSuccess: (s) => say(s, `${many(clear.length, 'title')} are in the library`, `${many(clear.length, 'title')} go into the library`), onSettled: async () => { await answered(); next(); },
  });
  const [title, text] = both.error ? parts(said(both.error)!) : [], failed = title && <Note tone="fail" title={title}>{text}</Note>;
  if (!c) return <>{failed}<Calm low title="Nothing to check">movo filed the rest by itself. It asks here when it isn't sure.</Calm>{filed.data && <Filed of={filed.data.filed} />}<Asking /></>;
  return (
    <>
      {all.length > 1 && (
        <div className="fi-queue">
          <div role="group" aria-label={`${all.length} to check`}>{all.map((x) => <button key={x.id} type="button" data-k={x.id} aria-current={x === c} aria-label={x.title.name} onClick={() => { go({ id: x.id }, { replace: true }); top(); }}><Small of={x.title} /></button>)}</div>
          {clear.length > 1 && <Button className="fi-sure" busy={both.isPending} onClick={() => both.mutate()}>{clear.length === all.length ? `Looks right for all ${clear.length}` : `Looks right for the ${clear.length} clear ones`}</Button>}
        </div>
      )}
      {failed}
      <Check key={c.id} of={c} onDone={next} />
      {all.length < 2 && <Asking />}
    </>
  );
}

function Check({ of: c, onDone }: { of: CheckView; onDone: () => void }) {
  const change = useCheckChange(c.id), say = useSaid(), [always, setAlways] = useState(false), [open, setOpen] = useState<'title' | 'remove'>(), t = c.title, other = t.id !== c.asked.id, app = c.app ?? 'the download app', more = c.code === 'more';
  const [want, setWant] = useState<string[]>();
  const answer = useMutation({
    mutationFn: (how: 'yes' | 'leave') => (how === 'yes' ? yes(c.id, always) : api<Settled>('POST', `/checks/${at(c.id)}/leave`)),
    onSuccess: async (s, how) => { await answered(); onDone(); if (more) return say(s, how === 'yes' ? "It's in the library" : 'It stays out of the library', how === 'yes' ? 'It goes into the library' : 'It stays out of the library'); if (how === 'yes') say(s, `${t.name} is in the library`, `${t.name} goes into the library`); else say(s, `movo leaves ${t.name} to ${app}`, `movo leaves ${t.name} to ${app}`); },
  });
  // The switch moves at once, and the next one builds on it, whatever the page loads meanwhile
  const tags = (now: string[]) => { setWant(now); change.mutate({ tags: now }); };
  const pick = (titleId: string) => { setWant(undefined); change.mutate({ titleId }); };
  const now = change.isPending && want ? c.tags.map((x) => ({ ...x, on: want.includes(x.tag) })) : c.tags;
  const films = c.code === 'two' && t.kind === 'movie' ? c.files.filter((f) => f.kind === 'video') : [], [title, text] = answer.error ? parts(said(answer.error)!) : [];
  return (
    <article className="fi-check">
      <div className="fi-what">
        <Poster key={t.id} id={t.id} title={t.name} quiet none={!t.id} />
        <div>
          <h2>{t.name}</h2>
          <p className="soft">{t.kind === 'series' ? c.what : kindOf(t)}. {c.byHand ? `Added in ${app}` : c.by.length > 0 && `For ${list(c.by.map((p) => p.name))}`}</p>
          <ul className="fi-clues">{c.clues.map((x) => <li key={x.text} className={x.ok ? 'ok' : 'odd'}><Icon name={x.ok ? 'check' : 'warn'} label={x.ok ? 'Fits' : 'Odd'} /><span>{x.text}</span></li>)}</ul>
          {other && c.asked.id && <p className="fi-note"><Icon name="info" /><span>{c.byHand ? 'You chose this title.' : `You chose this title. movo files it, and keeps looking for ${c.asked.name}.`}</span></p>}
          {!more && c.files.some((f) => f.kind === 'video') && <Button icon="search" onClick={() => setOpen('title')}>Another title</Button>}
        </div>
      </div>
      {c.rules.length > 1 && (
        <section className="group">
          <h2>Which rule fits better?</h2>
          <Choices label="Which rule fits better?" value={c.ruleId} onChange={(folderId) => change.mutate({ folderId })} items={c.rules.map((f) => [f.id, f.says ?? f.path, f.path])}>
            <Row title="Do the same next time" sub="The upper rule wins, and movo stops asking" trail={<Toggle on={always} onChange={setAlways} label="Do the same next time" />} />
          </Choices>
        </section>
      )}
      {c.goes && c.canFile && <Goes to={c.goes}>{c.howTitle}{c.howText && `. ${c.howText}`}</Goes>}
      {!c.canFile && <Note tone="need" title={c.howTitle ?? 'There is nothing new to file'}>{c.howText ?? 'Everything inside is in the library already.'}</Note>}
      {title && <Note tone="fail" title={title}>{text}</Note>}
      <div className="fi-do">
        {c.canFile && <Button big main icon="check" busy={answer.isPending && answer.variables === 'yes'} disabled={change.isPending} onClick={() => answer.mutate('yes')}>{more ? 'Keep it' : 'Looks right'}</Button>}
        {c.byHand || more ? <Button big busy={answer.isPending && answer.variables === 'leave'} onClick={() => answer.mutate('leave')}>{more ? 'Leave it out' : 'Leave it alone'}</Button> : <Button big main={!c.canFile} label={`Not this one: remove ${t.name}`} onClick={() => setOpen('remove')}>Not this one</Button>}
        {c.stays && <p>If you leave it out, the files stay in {c.stays}.</p>}
      </div>
      {c.canFile && <TagsAndFolder tags={now} folders={c.rules.length > 1 ? [] : c.folders} folderId={c.folderId} byTags={c.byTags} onTags={tags} onFolder={(folderId) => change.mutate({ folderId })} />}
      {films.length > 1 && (
        <section className="group">
          <h2>Which film is it?</h2>
          <Choices label="Which film is it?" value={films.find((f) => f.chosen)?.path ?? null} onChange={(film) => change.mutate({ film })} items={films.map((f) => [f.path, f.title ?? f.name, f.title ? `${f.name}, ${size(f.size)}` : size(f.size)])} />
          <p className="fi-foot">The {films.length > 2 ? 'others stay' : 'other one stays'} in the download folder.</p>
        </section>
      )}
      <Files of={c.files.filter((f) => !films.includes(f))} code={films.length ? 'two' : c.code} />
      {open === 'title' && <TitleSheet first={c.asked.id ? c.asked : t} now={t.id} file={c.files.find((f) => f.kind === 'video')?.name ?? c.release} onPick={(titleId) => { pick(titleId); setOpen(undefined); }} onClose={() => setOpen(undefined)} />}
      {open === 'remove' && <RemoveSheet check of={{ id: c.id, requestId: c.requestId, title: c.asked.id ? c.asked : t, app: c.app }} onClose={() => setOpen(undefined)} onDone={onDone} />}
    </article>
  );
}

const KIND: Record<string, [icon: IconName, says: string]> = { video: ['film', ''], subtitles: ['list', 'Subtitles'], extra: ['film', 'Goes to its extras folder, where Jellyfin shows it as an extra'], program: ['stop', 'A program. movo never opens it'], archive: ['file', "Packed. movo can't unpack it"], junk: ['file', 'Stays where it is'] };

function Files({ of: files, code }: { of: CheckFile[]; code: string }) {
  const [all, setAll] = useState(false), few = files.length > 4 && !all;
  if (!files.length) return null;
  const shown = few ? [...files.slice(0, 2), ...files.slice(2).filter((f) => f.kind !== 'video' && f.kind !== 'subtitles').slice(0, 4)] : files;
  return (
    <Group head={code === 'extra' || code === 'missing' ? many(files.length, 'file') : code === 'two' ? 'What else is inside' : 'What is inside'}>
      {shown.map((f) => <Row key={f.path} icon={KIND[f.kind]?.[0] ?? 'file'} title={<span className="fi-file">{f.name}</span>} sub={f.kind === 'subtitles' ? 'Subtitles' : [size(f.size), KIND[f.kind]?.[1]].filter(Boolean).join('. ')} />)}
      {files.length > 4 && <Row title={few ? `Show all ${files.length} files` : 'Show fewer'} chevron={false} onClick={() => setAll(!all)} />}
    </Group>
  );
}

const WHEN: Record<CheckWhen, string> = { unsure: "movo files what it's sure about, and asks about the rest.", always: 'Nothing goes into the library before somebody looked at it.', never: 'movo files everything by its best guess. You can still correct it afterwards.' };

export function Asking() {
  const ask = useTags().data?.ask, change = useTagsChange(), now = (change.isPending ? change.variables.ask : null) ?? ask;
  return !now ? null : (
    <section className="group">
      <h2>When movo asks</h2>
      <Seg label="When movo asks" value={now} items={[['unsure', 'When unsure'], ['always', 'Always'], ['never', 'Never']]} onChange={(when) => change.mutate({ ask: when })} />
      <p className="fi-foot">{WHEN[now]}</p>
    </section>
  );
}
