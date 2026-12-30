import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { api, queries } from '../../api/client';
import type { AppView, PlacesView, PlaceView, Trial } from '../../api/types';
import { Button, Group, Icon, list, Load, Note, Page, Row, Tag, Toggle, useToast } from '../../kit';
import { AppSheet } from './AppSheet';
import { faults, parts, spot, useApps, usePlaces, usePlacesChange, useRequests, useTempOff, waitsForApp } from './api';
import { Silent } from './needs';
import { Calm } from './pieces';
import { PlaceSheet } from './PlaceSheet';
import { After, Faults, WayPicture } from './Way';

export default function Places() {
  const q = usePlaces(), apps = useApps();
  return <Page title="Where downloads go"><Load of={q}>{(p) => <Load of={apps}>{(all) => <Film of={p} apps={all} />}</Load>}</Load></Page>;
}

/** Is everything fine, what happens to a film, and the one thing most people might want to change. The rest stays behind "More settings". */
function Film({ of: p, apps }: { of: PlacesView; apps: AppView[] }) {
  const change = usePlacesChange(), off = useTempOff(p.finished.path), [at, go] = useSearchParams(), more = at.has('more'), [open, setOpen] = useState<{ what: 'unfinished' | 'finished'; start?: boolean } | 'app'>();
  const none = !apps.length, q = none || apps.some((a) => a.kind === 'qBittorrent'), libs = [p.movies.path, p.series.path].filter((x) => x !== null), skip = (change.isPending ? change.variables.skipFull : null) ?? p.skipFull;
  const place = (what: 'unfinished' | 'finished', title: string, of: PlaceView) => <Row title={title} sub={of.path ? `${of.path}. ${spot(of)}` : 'No folder yet'} trail={<Button label={`Change the folder: ${title}`} onClick={() => setOpen({ what })}>Change</Button>} />;
  const first = <Row title="Download to a separate folder first" sub={p.tempWorks ? 'Good if you have a fast disk (SSD): your large disk stays quiet while films download.' : 'This qBittorrent is too old for it. It needs version 4.4 or later.'} trail={<Toggle on={p.temp} disabled={!p.tempWorks} label="Download to a separate folder first" onChange={(on) => (on ? setOpen({ what: 'unfinished' }) : off.mutate())} />} />;
  return (
    <>
      <State of={p} apps={apps} connect={() => setOpen('app')} />
      {none ? <section className="group"><h2>What happens to a new film</h2><WayPicture of={p} apps={apps} /></section> : <WayPicture of={p} apps={apps} />}
      {(q || p.usenet?.path) && (
        <Group k="choose">
          {q && !none && first}
          <button type="button" className="row fi-more" data-k="more-row" aria-expanded={more} aria-controls={more ? 'fi-more' : undefined} onClick={() => go(more ? {} : { more: '' }, { replace: true, preventScrollReset: true })}>
            <span className="body"><b>More settings</b><small>{`${q && !none ? 'Other folders, sharing and a test' : q ? 'Other folders and sharing' : 'The folder it downloads to'}. Most people never need ${q ? 'these' : 'this'}.`}</small></span><Icon name="down" />
          </button>
        </Group>
      )}
      {more && (
        <div id="fi-more" data-k="more">
          {q && (
            <>
              <Group head="Folders">
                {none && first}
                {p.temp && place('unfinished', 'While it downloads', p.unfinished)}
                {p.temp && <Row title="Don't wait when it's full" sub={`The next film then downloads straight to ${p.finished.path}. Off: movo asks you.`} trail={<Toggle on={skip} label="Don't wait when it's full" onChange={(skipFull) => change.mutate({ skipFull })} />} />}
                {place('finished', p.temp ? "When it's complete" : 'Where it downloads', p.finished)}
                {libs.length > 0 && <Row title="In your library" sub={list(libs)} to="/settings/tags" />}
              </Group>
              <After of={p} usenet={apps.some((a) => a.kind === 'sabnzbd')} />
            </>
          )}
          {p.usenet?.path && <Usenet of={p} />}
          {q && !none && <Group><Row title="Test with a small file" sub="movo puts one in the folder, sees if qBittorrent finds it, and removes it." trail={<Button icon="refresh" label="Test with a small file" onClick={() => setOpen({ what: p.temp ? 'unfinished' : 'finished', start: true })}>Test</Button>} /></Group>}
        </div>
      )}
      {open === 'app' ? <AppSheet onClose={() => setOpen(undefined)} /> : open && <PlaceSheet {...open} onClose={() => setOpen(undefined)} />}
    </>
  );
}

/** Nothing to do here, or exactly what isn't right, each with one button. */
function State({ of: p, apps, connect }: { of: PlacesView; apps: AppView[]; connect: () => void }) {
  const waiting = waitsForApp(useRequests()), silent = apps.filter((a) => !a.answers), homeless = !p.movies.path && !p.series.path;
  return (
    <>
      {apps.length > 0 && !silent.length && !homeless && !faults(p).length && <Calm title="All set, nothing to do here">A film waits in a folder until it's complete. Then movo puts it in your library.</Calm>}
      {!apps.length && <Note tone="need" title="Nothing downloads yet" actions={<Button main onClick={connect}>Connect a download app</Button>}>movo picks the film, and a separate program downloads it. Until you connect one, approved requests wait.</Note>}
      {silent.map((a) => <Silent key={a.kind} of={a} waiting={waiting} />)}
      {apps.length > 0 && homeless && <Note tone="need" title="Your library has no folder yet" actions={<Button to="/settings/folders">Choose a folder</Button>}>Choose where your movies and series are, so movo can put new ones there.</Note>}
      <Faults of={p} />
    </>
  );
}

/** SABnzbd can only change its folder while nothing is downloading, so movo may have to wait for that. */
function Usenet({ of: p }: { of: PlacesView }) {
  const toast = useToast(), now = p.usenet!, want = p.usenetSuggested, soon = p.usenetSoon;
  const put = async (path: string) => {
    const t = await api<Trial>('POST', '/files/places/usenet', { what: 'usenet', path, theirs: null });
    if (t.problem) throw new Error(t.problem.message);
    return (await queries.fetchQuery({ queryKey: ['clients', 'places'], queryFn: () => api<PlacesView>('GET', '/files/places'), staleTime: 0 })).usenetSoon;
  };
  const use = useMutation({ mutationFn: put, onSuccess: (waits, path) => { if (!waits) toast(`SABnzbd uses ${path}`, () => void put(now.path!).catch((e: Error) => toast(e.message))); } });
  const [title, text] = use.error ? parts(use.error.message) : [];
  return (
    <>
      <Group head="SABnzbd's folder" foot="SABnzbd needs a folder for itself, and can only change it while nothing is downloading.">
        <Row title="While it downloads" sub={`${now.path}. ${soon ? `Changes to ${soon} when nothing is downloading` : spot(now)}`} trail={soon ? <Tag tone="run" icon="clock">Waiting</Tag> : want && want !== now.path && <Button busy={use.isPending} onClick={() => use.mutate(want)}>Use {want}</Button>} />
      </Group>
      {title && <Note tone="fail" title={title}>{text}</Note>}
    </>
  );
}
