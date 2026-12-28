import { keepPreviousData, useMutation, useMutationState, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, ApiProblem, keep, problem, queries } from '../../api/client';
import { runs, useMe } from '../../api/me';
import type { IndexerChange, IndexerDraft, IndexerPage, IndexerView, ListRefreshed, OfferView, QualityChange, QualityExample, QualitySettings, SearchView, ShareRule, SiteListView, SitesView, SiteView, TestResult, TitleKind, TroubleKind } from '../../api/types';
import { ago, gb, list, useToast, type IconName } from '../../kit';
import type { Tone } from '../../kit/say';

const at = encodeURIComponent;
const useRuns = () => runs(useMe().data?.person);

// ---------- Indexers ----------

export const useIndexers = () => useQuery({ queryKey: ['indexers'], queryFn: () => api<IndexerView[]>('GET', '/indexers'), enabled: useRuns() });
/** Not asked for when the list says it is gone, so that a page on its way out doesn't ask once more. */
export function useIndexer(id: string) {
  const all = useIndexers(), gone = !!all.data && !all.isFetching && !all.data.some((x) => x.id === id);
  return { gone, page: useQuery({ queryKey: ['indexers', 'one', id], queryFn: () => api<IndexerPage>('GET', `/indexers/${at(id)}`), enabled: all.data ? all.data.some((x) => x.id === id) : all.isError }) };
}
const onlyName = (s: SiteView) => s.nameOnly;
/** Of some sites only the name is known. They come up when somebody types it, and don't count. */
const sorted = (v: SitesView) => ({ ...v, sites: v.sites.filter((s) => !onlyName(s)), names: v.sites.filter(onlyName) });

/** While the public list isn't here yet it is asked for again: soon when movo is getting it, and now and then when that didn't work. */
export const useSites = () => useQuery({ queryKey: ['indexers', 'sites'], queryFn: () => api<SitesView>('GET', '/sites'), enabled: useRuns(), select: sorted, refetchInterval: ({ state: { data } }) => (!data?.list || data.list.at ? false : data.list.problem ? 30_000 : 2000) });

/** Gets the newest list of sites. */
export function useRefresh() {
  const toast = useToast();
  return useMutation({
    mutationFn: async () => {
      const first = !queries.getQueryData<SitesView>(['indexers', 'sites'])?.list?.at, { mended } = await api<ListRefreshed>('POST', '/sites/refresh', {});
      await queries.invalidateQueries({ queryKey: ['indexers'] });
      return { first, mended };
    },
    onSuccess: ({ first, mended }) => { const n = queries.getQueryData<SitesView>(['indexers', 'sites'])?.sites.filter((s) => !onlyName(s)).length; toast(mended.length ? `${list(mended)} can be read again` : first && n ? `${num(n)} sites are here now` : 'The list is up to date'); },
  });
}

/** Trouble somebody or movo has to end. A limit ends by itself. */
export const inTrouble = (x: IndexerView) => x.on && !!x.trouble && x.trouble.kind !== 'limit';
export const useTroubled = () => (useIndexers().data ?? []).filter(inTrouble).length;
export const useAnyIndexer = () => !!useIndexers().data?.length;

export const EMPTY: IndexerDraft = { site: null, name: null, address: null, file: null, key: null, user: null, password: null, code: null, cookie: null, anyWay: false, agent: null, helper: null, unlock: false, fields: null };

/** Runs a test on the server, which answers line by line, so that each step shows when it happens. */
export async function follow(path: `/${string}`, body: unknown, show: (r: TestResult) => void, signal: AbortSignal): Promise<TestResult> {
  const lost = () => new ApiProblem('offline', "movo doesn't answer. Check that it runs, then try again.");
  const answer = await fetch(`/api${path}`, { method: 'POST', signal, headers: { 'X-Movo': '1', 'Content-Type': 'application/json', Accept: 'application/x-ndjson' }, body: JSON.stringify(body) }).catch((e: Error) => { throw e.name === 'AbortError' ? e : lost(); });
  if (answer.status === 401) void queries.invalidateQueries({ queryKey: ['me'] });
  if (!answer.ok) {
    const said = await answer.json().catch(() => null) as { code?: string; message?: string; field?: string } | null;
    throw new ApiProblem(said?.code ?? 'unknown', said?.message ?? "movo couldn't do that. Its log says more.", said?.field ?? null, answer.status);
  }
  const lines = answer.body!.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '', last: TestResult | undefined;
  for (;;) {
    const { done, value } = await lines.read();
    rest += value ?? '';
    const parts = rest.split('\n');
    rest = parts.pop()!;
    for (const line of parts) if (line) show((last = JSON.parse(line) as TestResult));
    if (done) break;
  }
  if (!last || !(last.indexer || last.problem)) throw lost();
  return last;
}

/*
 * A change shows at once, and one goes out after the other. What waits for its answer lies on top of what the server said last, and never in it:
 * the answer to the first of two doesn't take the second back, and one that is refused is gone by itself.
 */
const useWaiting = <T,>(mutationKey: string[]) => useMutationState({ filters: { mutationKey, status: 'pending' }, select: (m) => m.state.variables as T });
const oneAfterAnother = (mutationKey: string[]) => ({ mutationKey, scope: { id: mutationKey.join(' ') } });

type Change = Partial<Omit<IndexerChange, 'own'>> & { own?: Partial<ShareRule> };
const changes = (id: string) => ['indexers', 'change', id];

/** The indexer with what somebody has just pressed. */
export const useNow = (x: IndexerView) => useWaiting<Change>(changes(x.id)).reduce<IndexerView>((x, { own, skip, use, noCap, ...c }) => ({
  ...x, ...c as Partial<IndexerView>,
  ...(own && { goal: { ...x.goal, ...own } }), ...(noCap && { cap: null }),
  ...((skip || use) && { skippedCategories: [...x.skippedCategories.filter((n) => n !== use), ...(skip ? [skip] : [])] }),
}), x);

/** One change to one indexer. It counts at once, so there is no button for it, and what goes wrong is a sentence at the bottom. Send only what changes: the server puts it together. */
export function useChange(id: string) {
  const toast = useToast();
  const show = async (x: IndexerView) => {
    await keep<IndexerView[]>(['indexers'], (all) => all?.map((y) => (y.id === x.id ? x : y)));
    await keep<IndexerPage>(['indexers', 'one', id], (page) => page && { ...page, indexer: x });
  };
  return useMutation({ ...oneAfterAnother(changes(id)), mutationFn: (change: Change) => api<IndexerView>('PATCH', `/indexers/${at(id)}`, change), onSuccess: show, onError: (e) => toast(e.message) });
}

export async function remove(id: string) {
  await queries.cancelQueries({ queryKey: ['indexers'], exact: true });
  queries.setQueryData<IndexerView[]>(['indexers'], (all) => all?.filter((x) => x.id !== id));
  return api('DELETE', `/indexers/${at(id)}`).finally(() => queries.invalidateQueries({ queryKey: ['indexers'] }));
}

/** The titles that fit what somebody types, once they pause. */
export function useTitles(text: string) {
  const [settled, set] = useState('');
  useEffect(() => { const t = setTimeout(() => set(text.trim()), text.trim() ? 260 : 0); return () => clearTimeout(t); }, [text]);
  return { settled, found: useQuery({ queryKey: ['titles', 'search', settled, undefined], queryFn: () => api<SearchView>('GET', `/discover/search?q=${at(settled)}`), enabled: !!settled, placeholderData: keepPreviousData }) };
}

// ---------- Quality ----------

const QUALITY = ['quality', 'change'];
export const useQuality = () => useQuery({ queryKey: ['quality'], queryFn: () => api<QualitySettings>('GET', '/quality') });
export const useExample = (id: string, kind: TitleKind, title: string, by: string) => useQuery({ queryKey: ['quality', 'example', id, kind, title, by], queryFn: () => api<QualityExample>('GET', `/quality/example?id=${at(id)}&kind=${kind}&title=${at(title)}`), placeholderData: (before) => (before?.titles?.[0]?.id[0] === (kind === 'series' ? 's' : 'm') ? before : undefined) });
export const useQualityNow = (q: QualitySettings) => useWaiting<Partial<QualityChange>>(QUALITY).reduce<QualitySettings>((q, { accept, drop, ...c }) => ({
  ...q, ...c as Partial<QualitySettings>, ...((accept || drop) && { languages: [...q.languages.filter((l) => l !== drop), ...(accept ? [accept] : [])] }),
}), q);
export const useQualityChange = () => useMutation({ ...oneAfterAnother(QUALITY), mutationFn: (change: Partial<QualityChange>) => api<QualitySettings>('PUT', '/quality', change), onSuccess: (now) => keep(['quality'], now) });
export const useQualityChosen = () => !!useQuality().data?.chosen;

export function useQualitySub() {
  const q = useQuality().data;
  if (!q) return '';
  const name = (id: string) => q.all.find((x) => x.id === id)?.name ?? '', low = (id: string) => (q.all.find((x) => x.id === id)?.ready ? name(id).toLowerCase().replace('tv', 'TV') : name(id));
  return q.movies === q.series ? name(q.movies) : `${name(q.movies)} for movies, ${low(q.series)} for series`;
}

// ---------- Words ----------

export const kindOf = (s: { protocol: string }) => (s.protocol === 'usenet' ? 'Usenet' : 'Torrents');
export const ACCESS = { open: 'open to everyone', free: 'free account', members: 'members only' } as const;
/** A site in a few words. */
export const about = (s: SiteView, language: boolean) => `${s.text || cap([s.movies && 'movies', s.series && 'series'].filter(Boolean).join(' and '))}${language && s.language ? `, ${s.language}` : ''}. ${kindOf(s)}, ${ACCESS[s.access]}`;
/** Where the list of sites comes from. */
export const credit = ({ from }: SiteListView) => (from ? `It comes from the public site files of the ${from.name} project. movo isn't connected to it.` : '');
export const day = (at: string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
/** The feed has its own icon in the list, and only there. */
export const iconOf = (s: SiteView, line = false): IconName => (line && s.how === 'feed' ? 'rss' : s.protocol === 'usenet' ? 'server' : 'indexers');
export const host = (address: string) => address.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
export const secs = (ms: number) => `${(Math.max(ms, 50) / 1000).toFixed(1)} s`;
export const num = (n: number) => n.toLocaleString('en-US');
export const cap = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
export const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

const TIMES: Record<number, string> = { 1: 'as much as you took', 1.5: 'one and a half times what you took', 2: 'twice what you took', 3: 'three times what you took' };
export const goalText = ({ ratio, days: d }: ShareRule) => {
  const back = ratio != null && `you gave back ${TIMES[ratio] ?? `${ratio} times what you took`}`;
  return back && d != null ? `until ${back}, or ${days(d)}` : back ? `until ${back}` : d != null ? `for ${days(d)}` : 'as long as you like';
};

/** What is wrong, as a tag. Its words and its button come from the server. */
export const TROUBLE: Record<TroubleKind, { tone: Tone; tag: string; icon: IconName }> = {
  key: { tone: 'need', tag: 'Key refused', icon: 'key' },
  cookie: { tone: 'need', tag: 'Cookie ran out', icon: 'cookie' },
  signIn: { tone: 'need', tag: 'Stopped', icon: 'lock' },
  code: { tone: 'need', tag: 'Wants a code', icon: 'phone' },
  locked: { tone: 'need', tag: 'Stopped', icon: 'lock' },
  moved: { tone: 'need', tag: 'Moved', icon: 'globe' },
  page: { tone: 'fail', tag: "Can't be read", icon: 'warn' },
  limit: { tone: 'need', tag: 'Limit reached', icon: 'clock' },
  down: { tone: 'fail', tag: 'Not working', icon: 'warn' },
};
/** Only a new try can tell: nothing has to be typed first. */
export const triesAgain = (x: IndexerView) => x.trouble?.act === 'Test again';

const FROM: Record<string, string> = { BluRay: 'from a disc', 'WEB-DL': 'from a streaming service', WEBRip: 'recorded from a stream', Remux: 'the disc itself', HDTV: 'recorded from TV', DVD: 'from a DVD', CAM: 'filmed in a cinema', Screener: 'a preview copy' };
export const sharp = (r: number | null) => (r === 2160 ? '4K' : r ? `${r}p` : 'Sharpness unknown');
/** One release in a few words, for the list of a search. */
export const facts = (o: OfferView) => [sharp(o.facts.resolution), o.facts.source && (FROM[o.facts.source] ?? o.facts.source), gb(o.size), o.seeds != null ? `${o.seeds} sharing` : o.protocol === 'usenet' && o.publishedAt ? `${days(Math.max(0, Math.floor((Date.now() - Date.parse(o.publishedAt)) / 86_400_000)))} old` : null, o.indexerName].filter(Boolean).join(', ');

export const agoLow = (when: string) => { const t = ago(when); return `${t.charAt(0).toLowerCase()}${t.slice(1)}`; };
export { problem };
