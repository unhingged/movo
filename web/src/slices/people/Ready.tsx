import { useMutation, useQuery } from '@tanstack/react-query';
import { api, problem, queries } from '../../api/client';
import type { AppView, EmailView, IndexerView, NtfyView, ScanView } from '../../api/types';
import { Group, list, many, Note, Row, StepBody } from '../../kit';
import { setupSteps } from '../../slices';
import { askedOmdb } from '../catalogue/OmdbGuide';
import { useSubs } from '../subtitles/api';

const some = (all: (string | 0 | false | undefined | null)[]) => all.filter((x): x is string => !!x);
/** What another part knows, under the key that part uses, so both show the same. */
const useTheirs = <T,>(step: string, key: string[], path: `/${string}`) => useQuery({ queryKey: key, queryFn: () => api<T>('GET', path), enabled: setupSteps().some((s) => s.id === step) }).data;

/** The end of the guide: what works, and what was left for later. */
export function Ready({ done, go }: { done: (step: string) => boolean; go: (step: string) => void }) {
  const scan = useTheirs<ScanView>('folders', ['library', 'scan'], '/library/scan'), indexers = useTheirs<IndexerView[]>('indexers', ['indexers'], '/indexers'), apps = useTheirs<AppView[]>('clients', ['clients'], '/clients');
  const email = useTheirs<EmailView>('messages', ['notify', 'email'], '/email'), ntfy = useTheirs<NtfyView>('messages', ['notify', 'ntfy'], '/notify');
  const subs = useSubs().data;
  const open = useMutation({ mutationFn: () => api('POST', '/setup/done'), onSuccess: () => queries.invalidateQueries({ queryKey: ['me'] }) });
  const have = list(some([scan?.movies && many(scan.movies, 'movie'), scan?.series && many(scan.series, 'series', 'series')])), mail = email && email.state !== 'off', half = email?.state === 'off' && email.draft;
  const ways = some([ntfy?.phones.on && 'on their phones', mail && 'by email', ntfy?.on && 'through your own ntfy server']);

  const yes: [string, string][] = [
    ...(have ? [[`${have} in the library`, 'Everyone can look through them'] as [string, string]] : []),
    done('indexers') && done('clients') ? ['Finds and downloads new titles', `${many(indexers?.length ?? 0, 'indexer')}, ${list((apps ?? []).map((a) => a.name))}`] : ['Takes requests', 'They wait until movo can search and download'],
    ...(done('player') ? [['Tells Jellyfin about new films', 'They show up there by themselves'] as [string, string]] : []),
    ...(subs && done('subtitles') ? [['Finds subtitles', `${list(subs.home.map((l) => l.name))}, made for each copy`] as [string, string]] : []),
    ...(done('scores') ? [['Shows three scores', 'IMDb, Rotten Tomatoes and Metacritic'] as [string, string]] : []),
    ...(ways.length ? [['Tells people what happens', list(ways).replace(/^./, (c) => c.toUpperCase())] as [string, string]] : []),
    ['Backs itself up every night', 'Keeps the last seven'],
  ];
  const lack: Record<string, [string, string]> = {
    tmdb: ['No key for the movie database', "movo can't show or find movies and series"],
    folders: ['No folders yet', 'movo has nowhere to put anything'],
    indexers: ['No indexer', "movo can't find anything new"],
    clients: ['No download app', 'Approved requests wait'],
    player: ["Jellyfin isn't connected", 'You watch in movo'],
    subtitles: ['No subtitles', 'There is only what comes inside a film'],
    scores: askedOmdb() ? ['The key from OMDb is still missing', 'Paste it when their email is there'] : ['No score from Rotten Tomatoes', 'The one from IMDb is there'],
    messages: half ? ["Email isn't finished", 'movo remembers where you were'] : ['No messages', 'Nobody hears when something is ready'],
    household: ['Nobody else is invited', 'Only you can ask for things'],
  };
  const no = setupSteps().filter((s) => lack[s.id] && (!done(s.id) || (s.id === 'messages' && half)));
  return (
    <StepBody title={no.some((s) => ['tmdb', 'folders', 'indexers', 'clients'].includes(s.id)) ? 'movo is ready to open' : 'Everything works'} text={no.length ? "What's missing can wait. You can add it now, or later in Settings." : 'From here on, movo looks after itself and asks you only when it needs you.'} main={{ label: 'Open movo', busy: open.isPending, onClick: () => open.mutate() }}>
      {problem(open.error) && <Note tone="fail" title={problem(open.error)} />}
      <Group head="Works now">{yes.map(([title, sub]) => <Row key={title} icon="check" tone="ready" title={title} sub={sub} />)}</Group>
      {no.length > 0 && <Group head="Still missing">{no.map((s) => <Row key={s.id} icon="minus" title={lack[s.id]![0]} sub={lack[s.id]![1]} onClick={() => go(s.id)} />)}</Group>}
    </StepBody>
  );
}
