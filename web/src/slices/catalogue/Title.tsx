import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router';
import { api, ApiProblem, problem } from '../../api/client';
import { runs, usePerson } from '../../api/me';
import type { Credit, TitleView } from '../../api/types';
import { ago, Button, Empty, gb, Go, Group, list, many, Note, Page, Row, Slot, useAsk, useToast } from '../../kit';
import { useFacts } from '../subtitles/marks';
import { About } from './About';
import { held, real } from './answer';
import { cardOf, titleQuery, useAsked, useLike, usePlace, useQualities, useTitleView } from './api';
import { FromDatabase, length, Old, res, Shelf } from './pieces';
import { Credits } from './Scores';
import { Seasons, start } from './Seasons';
import { Top } from './Top';
import './catalogue.css';
import './title.css';

/* One title, as in prototype/demo/title.js: what it is, whether it is good, whether it is here and how to get it, then who is in it, which languages,
   which episodes, and for whoever runs movo, what to do about the files. */
export default function Title() {
  const id = useParams().id!, at = useLocation(), from = at.state as { name?: string; none?: boolean } | null, title = useTitleView(id), t = title.data, card = useMemo(() => cardOf(id), [id]);
  // Opened by its address, no poster flies in, so movo first finds out whether there is one
  const none = t || card ? !(t ?? card)!.hasPoster : from?.none ?? at.key === 'default', called = t?.name ?? card?.name ?? from?.name, name = called ?? 'Title';
  if (title.error && !t && title.error instanceof ApiProblem && title.error.code === 'missing')
    return <Page title="Title"><Empty icon="film" title="This title is gone" action={<Button main to="/discover">Go to Discover</Button>}>It may have been removed from the movie database.</Empty></Page>;
  if (title.error && !t) return <Page title={name}><FromDatabase of={title}>{() => null}</FromDatabase></Page>;
  return (
    <Page title={name} art wide light={none ? null : [id, 1]}>
      {/* The top is there before the answer, so a poster that was pressed has a place to fly to, and the picture from Discover stays */}
      <Top key={id} id={id} of={t} known={t ?? card} name={called} none={none} />
      {t && <Below key={`b-${id}`} of={t} />}
    </Page>
  );
}

const Names = ({ head, of }: { head: string; of: Credit[] }) => (
  <div><dt>{head}</dt><dd>{of.map((p) => <Go key={p.id} className="ti-name" to={`/search?q=${encodeURIComponent(p.name)}&person=${p.id}`}>{p.name}</Go>)}</dd></div>
);

function Below({ of: t }: { of: TitleView }) {
  const me = usePerson(), admin = runs(me), like = useLike(t.id).data, place = usePlace(t)?.next, [about, setAbout] = useState(false), [picked, setPicked] = useState<number | null>(null), typed = Number(useSearchParams()[0].get('season'));
  const season = picked ?? (t.seasons.some((s) => s.number === typed) ? typed : place && real(t).some((s) => s.number === place.season) ? place.season : start(t)), copy = useSpecs(t), set = t.collection;
  // Beside the description stands what is asked about most: the copy of a film, and of a series that goes on, what comes next
  const next = t.kind === 'series' && t.running && held(t) && real(t).some((s) => s.marks.includes('here')), rest = next && copy, care = admin && !!t.files?.length, eps = t.kind === 'series' && t.seasons.length > 0;
  return (
    <>
      <div className="ti-body">
        <div className="ti-said">
          <Old since={t.oldSince} />
          <Slot name="title-said" titleId={t.id} />
          {t.goneAt && admin && <Gone of={t} />}
        </div>
        <div className="ti-band">
          <div className="ti-text">
            <p className="ti-sum">{t.overview || 'The movie database has no description yet.'}</p>
            <dl className="ti-people">
              {t.by.length > 0 && <Names head={t.kind === 'series' ? 'Created by' : 'Directed by'} of={t.by} />}
              {t.cast.length > 0 && <Names head="With" of={t.cast} />}
              {set && <div><dt>Part of</dt><dd><span className="ti-set">{set.name}{set.part && set.of ? `, ${set.part} of ${set.of}` : ''}</span></dd></div>}
            </dl>
            <div className="acts"><Button icon="info" onClick={() => setAbout(true)}>More about it</Button></div>
          </div>
          <div className="ti-side">
            {next ? <Slot name="title-follow" titleId={t.id} /> : copy}
            {!admin && <Slot name="title-wrong" titleId={t.id} />}
          </div>
        </div>
        {eps && <Seasons of={t} season={season} onSeason={setPicked} />}
        {(rest || care) && <div className={`ti-care ${rest && care ? 'two' : !eps && !rest ? 'near' : ''}`}>{rest}{care && <Care of={t} season={season} />}</div>}
      </div>
      {like && <Shelf k="like" head="More like this" titles={like} />}
      <Credits of={t} />
      {about && <About of={t} onClose={() => setAbout(false)} />}
      <Slot name="title-windows" titleId={t.id} />
    </>
  );
}

/** What the copy is like, or what somebody would get, as far as the names of the files say. */
function useSpecs(t: TitleView) {
  const me = usePerson(), c = t.goneAt && !t.copy?.coming ? null : t.copy, guess = !c && !t.goneAt && me.role !== 'viewer', f = useAsked(t.id, true).data?.forecast, facts = guess ? f?.offer?.facts : null, wants = useQualities().data?.languages ?? [], more = useFacts(t.id);
  if (!c && !facts) return null;
  const p = (c ?? facts)!.resolution, sound = c ? c.sound : facts!.languages.length ? facts!.languages : [t.language], lack = wants.find((l) => l !== 'English' && !sound.includes(l));
  const inside = c ? c.subtitles : facts!.subtitles, subs = [...new Set([...(more.gets ?? []), ...inside])];
  const cells: [name: string, value: string, about: string][] = [
    ['Picture', [res(p) || 'Not known', ((c ?? facts)!.hdr || (c ?? facts)!.dolbyVision) && 'HDR'].filter(Boolean).join(', '), p === 2160 ? 'Sharp on a big TV' : p === 1080 ? 'Sharp on most TVs' : p ? 'Fine on a phone or tablet' : "The name doesn't say"],
    ['Sound', list(sound), sound.length > 1 ? 'You choose while you watch' : lack ? `No ${lack} sound` : 'The original'],
    // Once it is here, the line right under "Ready to watch" says it
    ...(more.here ? [] : [['Subtitles', subs.length ? list(subs) : c && !c.coming ? 'None beside it' : 'Not known yet', more.gets?.length ? 'movo gets them with it' : subs.length ? 'What comes inside it' : c && !c.coming ? 'The file itself may have some' : "The name doesn't say"] as [string, string, string]]),
    ['Size', gb(c?.size ?? f!.size), t.kind === 'series' ? many(real(t).reduce((n, s) => n + s.episodes, 0), 'episode') : t.minutes ? length(t.minutes) : ''],
  ];
  return (
    <section className="group" data-k="specs">
      <h2>{c && !c.coming ? 'Your copy' : t.request ? 'What is coming' : "What you'd get"}</h2>
      <dl className={`ti-specs ${more.here ? 'sb-three' : ''}`}>{cells.map(([k, v, s]) => <div key={k} className="ti-spec" data-k={`sp-${k}`}><dt>{k}</dt><dd>{v}<small>{s}</small></dd></div>)}</dl>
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
  const files = t.files!, ask = useAsk(), remove = useRemove(), client = useQueryClient(), size = sizeOf(t), path = folderOf(files[0]!.path);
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
        <Slot name="title-files" titleId={t.id} path={path} />
        <Slot name="title-wrong" titleId={t.id} season={t.kind === 'series' ? season : undefined} />
        <Row icon="trash" title="Remove from the library" sub={`${t.frees === 0 ? 'Frees nothing while the download app shares it' : `Frees ${gb(t.frees ?? size)}`}. Added ${ago(t.addedAt!).toLowerCase()}`} onClick={() => void drop()} />
      </Group>
      {problem(remove.error) && <Note tone="fail" title="Not everything was removed">{problem(remove.error)}</Note>}
    </>
  );
}
