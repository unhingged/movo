import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { api, ApiProblem, problem } from '../../api/client';
import { runs, usePerson } from '../../api/me';
import type { Credit, TitleCard, TitleView, UnsureView } from '../../api/types';
import { ago, Button, Code, Empty, Frames, gb, Go, Group, hasSlot, Icon, list, many, Note, Page, Row, Sheet, Slot, useAsk, useToast, Waiting } from '../../kit';
import { answer, held, real } from './answer';
import { titleQuery, useAsked, useLike, useQualities, useTitleView } from './api';
import { MatchSheet } from './MatchSheet';
import { FromDatabase, length, Old, Rating, res, Shelf, Stand } from './pieces';
import { Seasons, start } from './Seasons';
import { Watch } from './Watch';
import './catalogue.css';

export default function Title() {
  const id = useParams().id!, at = useLocation(), from = at.state as { name?: string; none?: boolean } | null, title = useTitleView(id), t = title.data;
  // Opened by its address, no poster flies in, so movo first finds out whether there is one
  const none = t ? !t.hasPoster : from?.none ?? at.key === 'default', name = t?.name ?? from?.name ?? 'Title';
  if (title.error && !t && title.error instanceof ApiProblem && title.error.code === 'missing')
    return <Page title="Title"><Empty icon="film" title="This title is gone" action={<Button main to="/discover">Go to Discover</Button>}>It may have been removed from the movie database.</Empty></Page>;
  if (title.error && !t) return <Page title={name}><FromDatabase of={title}>{() => null}</FromDatabase></Page>;
  return (
    <Page title={name} art wide light={none ? null : [id, 1]}>
      {/* The poster is there before the answer, so the one that was pressed has a place to fly to */}
      <section className="me-hero ti-hero" data-k={`h-${id}`}>
        <Stand id={id} title={name} none={none} land />
        {t ? <Hero of={t} /> : <div className="me-say">{from?.name && <h1>{from.name}</h1>}<Waiting /></div>}
      </section>
      {t && <Below key={id} of={t} />}
    </Page>
  );
}

function years(t: TitleView) {
  if (t.kind === 'movie' || !t.year) return t.year;
  return t.running ? `Since ${t.year}` : !t.lastYear || t.lastYear === t.year ? t.year : `${t.year} to ${t.lastYear}`;
}

function Hero({ of: t }: { of: TitleView }) {
  const a = answer(t, usePerson(), useAsked(t.id, true).data), n = real(t).length;
  return (
    <div className="me-say">
      <h1>{t.name}</h1>
      <p className="me-facts">
        {years(t) && <span>{years(t)}</span>}
        {(n || t.minutes) && <span>{n ? many(n, 'season') : length(t.minutes!)}</span>}
        {t.genres.length > 0 && <span>{t.genres.join(', ')}</span>}
        {t.rating != null && <Rating of={t.rating} />}
      </p>
      <div className={`ti-answer ${a.tone}`} data-k="answer" role="status">
        <Icon name={a.icon} />
        <div><b>{a.head}</b>{a.sub.trim() && <p>{a.sub}</p>}{a.frames && t.request && <Frames of={t.request} big />}</div>
      </div>
      <Watch id={t.id} here={held(t)}><Slot name="title-action" titleId={t.id} /></Watch>
      <p className="me-sum">{t.overview || 'The movie database has no description yet.'}</p>
      <dl className="ti-people">
        {t.by.length > 0 && <Names head={t.kind === 'series' ? 'Created by' : 'Directed by'} of={t.by} />}
        {t.cast.length > 0 && <Names head="With" of={t.cast} />}
      </dl>
    </div>
  );
}

/* Finished, and shown nowhere: the approved prototype has no trailer. To show it, put <Trailer of={t} /> after the slot title-action. */
export const Trailer = ({ of: t }: { of: TitleView }) => t.trailer && <Button icon="open" href={t.trailer}>Trailer</Button>;

const Names = ({ head, of }: { head: string; of: Credit[] }) => (
  <div><dt>{head}</dt><dd>{of.map((p) => <Go key={p.id} className="ti-name" to={`/search?q=${encodeURIComponent(p.name)}&person=${p.id}`}>{p.name}</Go>)}</dd></div>
);

function Below({ of: t }: { of: TitleView }) {
  const me = usePerson(), like = useLike(t.id).data, [picked, setPicked] = useState<number | null>(null), season = picked ?? start(t);
  return (
    <>
      <div className="ti-below">
        <Old since={t.oldSince} />
        <Slot name="title-said" titleId={t.id} />
        {t.goneAt && runs(me) && <Gone of={t} />}
        {t.kind === 'series' && <Seasons of={t} season={season} onSeason={setPicked} />}
        <Slot name="title-follow" titleId={t.id} />
        <Specs of={t} />
        {runs(me) ? !!t.files?.length && <Care of={t} season={season} /> : <Slot name="title-wrong" titleId={t.id} />}
      </div>
      {like && <Shelf k="like" head="More like this" titles={like} />}
    </>
  );
}

/** What the copy is like, or what somebody would get, as far as the names of the files say. */
function Specs({ of: t }: { of: TitleView }) {
  const me = usePerson(), c = t.goneAt && !t.copy?.coming ? null : t.copy, guess = !c && !t.goneAt && me.role !== 'viewer', f = useAsked(t.id, true).data?.forecast, facts = guess ? f?.offer?.facts : null, wants = useQualities().data?.languages ?? [];
  if (!c && !facts) return null;
  const p = (c ?? facts)!.resolution, sound = c ? c.sound : facts!.languages.length ? facts!.languages : [t.language], lack = wants.find((l) => l !== 'English' && !sound.includes(l));
  const subs = c ? c.subtitles : facts!.subtitles;
  const cells: [name: string, value: string, about: string][] = [
    ['Picture', [res(p) || 'Not known', ((c ?? facts)!.hdr || (c ?? facts)!.dolbyVision) && 'HDR'].filter(Boolean).join(', '), p === 2160 ? 'Sharp on a big TV' : p === 1080 ? 'Sharp on most TVs' : p ? 'Fine on a phone or tablet' : "The name doesn't say"],
    ['Sound', list(sound), sound.length > 1 ? 'You choose in Jellyfin' : lack ? `No ${lack} sound` : 'The original'],
    ['Subtitles', subs.length ? list(subs) : c && !c.coming ? 'None beside it' : 'Not known yet', subs.length ? 'On or off in Jellyfin' : c && !c.coming ? 'The file itself may have some' : "The name doesn't say"],
    ['Size', gb(c?.size ?? f!.size), t.kind === 'series' ? many(real(t).reduce((n, s) => n + s.episodes, 0), 'episode') : t.minutes ? length(t.minutes) : ''],
  ];
  return (
    <section className="group" data-k="specs">
      <h2>{c && !c.coming ? 'Your copy' : t.request ? 'What is coming' : "What you'd get"}</h2>
      <dl className="ti-specs">{cells.map(([k, v, s]) => <div key={k} className="ti-spec" data-k={`sp-${k}`}><dt>{k}</dt><dd>{v}<small>{s}</small></dd></div>)}</dl>
    </section>
  );
}

/** The folder of the title itself, not the one of its first season. */
const folderOf = (path: string) => path.replace(/[\\/][^\\/]+$/, '').replace(/[\\/](season|series|s|évad|specials)[ ._-]*\d*$/i, '');

const sizeOf = (t: TitleView) => t.files?.reduce((n, f) => n + f.size, 0) ?? 0;

/** Deletes what this person saw. The server refuses with "changed" when something came or went since then. */
function useRemove() {
  const toast = useToast();
  return useMutation({ mutationFn: (t: TitleView) => api('DELETE', `/library/titles/${encodeURIComponent(t.id)}?files=${t.files?.length ?? 0}&size=${sizeOf(t)}`), onSuccess: (_, t) => toast(`${t.name} was removed`) });
}

function Gone({ of: t }: { of: TitleView }) {
  const forget = useRemove();
  return <Note tone="need" title="Its files vanished" actions={<Button busy={forget.isPending} onClick={() => forget.mutate(t)}>Take it off the list</Button>}>{problem(forget.error) ?? `Somebody deleted or moved them ${ago(t.goneAt!).toLowerCase()}. If they come back, movo sees it by itself.`}</Note>;
}

/** For people who run movo. Its rows come from three parts. */
function Care({ of: t, season }: { of: TitleView; season: number }) {
  const files = t.files!, ask = useAsk(), remove = useRemove(), client = useQueryClient(), [open, setOpen] = useState(false), size = sizeOf(t), path = folderOf(files[0]!.path);
  const drop = async (now = t, again = '') => {
    if (!await ask({ title: `Remove ${now.name}?`, text: `${again}This deletes ${gb(sizeOf(now))} from the disk. It can't be undone, but anyone can ask for it again.`, ok: 'Remove', danger: true })) return;
    remove.mutate(now, {
      // The question comes back with what is there now, so the person can decide again
      onError: async (e) => {
        if (!(e instanceof ApiProblem && e.code === 'changed')) return;
        const next = await client.fetchQuery({ ...titleQuery(now.id), staleTime: 0 });
        remove.reset();
        if (next.files?.length) await drop(next, `Its files changed since you looked: ${next.files.length === 1 ? 'there is 1' : `there are ${next.files.length}`} now. `);
      },
    });
  };
  return (
    <>
      <Group head="Looking after it" foot="Only people who run movo see this.">
        {hasSlot('title-files') ? <Slot name="title-files" titleId={t.id} path={path} /> : <Row icon="folder" title="Folder and tags" sub={<span className="ti-path">{path}</span>} onClick={() => setOpen(true)} />}
        <Slot name="title-wrong" titleId={t.id} season={t.kind === 'series' ? season : undefined} />
        <Row icon="trash" title="Remove from the library" sub={`${t.frees === 0 ? 'Frees nothing while the download app shares it' : `Frees ${gb(t.frees ?? size)}`}. Added ${ago(t.addedAt!).toLowerCase()}`} onClick={() => void drop()} />
      </Group>
      {problem(remove.error) && <Note tone="fail" title="Not everything was removed">{problem(remove.error)}</Note>}
      {open && <Files of={t} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Every file, and the way out when movo took it for the wrong title. Only until the part that knows folders and tags has its own row. */
function Files({ of: t, onClose }: { of: TitleView; onClose: () => void }) {
  const files = t.files!, sets = [...new Set(files.map((f) => f.set))], [other, setOther] = useState<UnsureView | null>(null);
  if (other) return <MatchSheet of={other} was={t.name} onClose={() => { setOther(null); onClose(); }} />;
  return (
    <Sheet title={files.length === 1 ? 'The file' : 'The files'} onClose={onClose}>
      {sets.map((set) => {
        const some = files.filter((f) => f.set === set);
        return (
          <section className="group" key={set}>
            <div className="rows">
              {some.map((f) => <Row key={f.path} title={<Code>{f.path.slice(folderOf(f.path).length + 1)}</Code>} sub={[f.episodes.map((e) => `S${e.season} E${e.number}`).join(', '), gb(f.size), res(f.facts.resolution), f.facts.source].filter(Boolean).join(', ')} />)}
              <Row icon="film" title={some.length === 1 ? 'This is another title' : 'These are another title'} sub={<span className="ti-path">{folderOf(some[0]!.path)}</span>} onClick={() => setOther({ id: set, file: some[0]!.path, files: some.length, size: some.reduce((n, f) => n + f.size, 0), kind: t.kind, read: '', guesses: [] as TitleCard[] })} />
            </div>
          </section>
        );
      })}
    </Sheet>
  );
}
