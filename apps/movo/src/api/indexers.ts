/* Indexers, after web/src/slices/indexers/api.ts: the same addresses, and the same first words in the keys. */
import { useMutation, useMutationState, useQuery } from '@tanstack/react-query';
import { fetch as stream } from 'expo/fetch';
import { toast } from '../kit/talk';
import { ago, list, type IconName, type Tone } from '../look';
import { api, ApiProblem, keep, papers, problem, queries, runs, useMe } from './client';
import { session } from './session';
import type { IndexerChange, IndexerDraft, IndexerPage, IndexerView, ListRefreshed, ShareRule, SiteListView, SitesView, SiteView, TestResult, TroubleKind } from './types';

const at = encodeURIComponent, useRuns = () => runs(useMe().data?.person);

export const useIndexers = () => useQuery({ queryKey: ['indexers'], queryFn: () => api<IndexerView[]>('GET', '/indexers'), enabled: useRuns() });
/** Not asked for when the list says it is gone, so that a page on its way out doesn't ask once more. */
export function useIndexer(id: string) {
  const all = useIndexers(), gone = !!all.data && !all.isFetching && !all.data.some((x) => x.id === id);
  return { gone, page: useQuery({ queryKey: ['indexers', 'one', id], queryFn: () => api<IndexerPage>('GET', `/indexers/${at(id)}`), enabled: !!id && (all.data ? all.data.some((x) => x.id === id) : all.isError) }) };
}
/** Of some sites only the name is known. They come up when somebody types it, and don't count. */
const sorted = (v: SitesView) => ({ ...v, sites: v.sites.filter((s) => !s.nameOnly), names: v.sites.filter((s) => s.nameOnly) });
/** While the public list isn't here yet it is asked for again: soon when movo is getting it, and now and then when that didn't work. */
export const useSites = (on = true) => useQuery({ queryKey: ['indexers', 'sites'], queryFn: () => api<SitesView>('GET', '/sites'), enabled: useRuns() && on, select: sorted, refetchInterval: ({ state: { data } }) => (!data?.list || data.list.at ? false : data.list.problem ? 30_000 : 2000) });

/** The languages movo takes releases in. Sites in these come first. */
export const useLanguages = () => useQuery({ queryKey: ['quality'], queryFn: () => api<{ languages: string[] }>('GET', '/quality'), enabled: useRuns(), select: (q) => q.languages });

/** Gets the newest list of sites. What can be read again is said. That nothing was new stands beside the button: data is empty then. */
export const useRefresh = () => useMutation({
  mutationFn: async () => { const { mended } = await api<ListRefreshed>('POST', '/sites/refresh', {}); await queries.invalidateQueries({ queryKey: ['indexers'] }); return mended; },
  onSuccess: (mended) => { if (mended.length) toast(`${list(mended)} can be read again`); },
});

/** Trouble somebody or movo has to end. A limit ends by itself. */
export const inTrouble = (x: IndexerView) => x.on && !!x.trouble && x.trouble.kind !== 'limit';
export const EMPTY: IndexerDraft = { site: null, name: null, address: null, file: null, key: null, user: null, password: null, code: null, cookie: null, anyWay: false, agent: null, helper: null, unlock: false, fields: null };

/** Runs a test on the server, which answers line by line, so that each step shows when it happens. */
export async function follow(path: `/${string}`, body: unknown, show: (r: TestResult) => void, signal: AbortSignal): Promise<TestResult> {
  const { base } = session(), lost = () => new ApiProblem('offline', "movo doesn't answer. Check that it runs, then try again.");
  const answer = await stream(`${base}/api${path}`, { method: 'POST', signal, headers: { ...papers(), 'X-Movo': '1', 'Content-Type': 'application/json', Accept: 'application/x-ndjson' }, body: JSON.stringify(body) }).catch((e: Error) => { throw signal.aborted ? e : lost(); });
  if (answer.status === 401) void queries.invalidateQueries({ queryKey: ['me'] });
  if (!answer.ok) {
    const said = await answer.json().catch(() => null) as { code?: string; message?: string; field?: string } | null;
    throw new ApiProblem(said?.code ?? 'unknown', said?.message ?? "movo couldn't do that. Its log says more.", said?.field ?? null, answer.status);
  }
  const lines = answer.body!.getReader(), text = new TextDecoder();
  let rest = '', last: TestResult | undefined;
  for (;;) {
    const { done, value } = await lines.read();
    rest += value ? text.decode(value, { stream: true }) : '';
    const parts = rest.split('\n');
    rest = parts.pop()!;
    for (const line of done && rest ? [...parts, rest] : parts) if (line.trim()) show((last = JSON.parse(line) as TestResult));
    if (done) break;
  }
  if (!last || !(last.indexer || last.problem)) throw lost();
  return last;
}

/* A change shows at once, and one goes out after the other. What waits for its answer lies on top of what the server said last, and never in it. */
type Change = Partial<Omit<IndexerChange, 'own'>> & { own?: Partial<ShareRule> };
const changes = (id: string) => ['indexers', 'change', id];

/** The indexer with what somebody has just pressed. */
export const useNow = (x: IndexerView) => useMutationState({ filters: { mutationKey: changes(x.id), status: 'pending' }, select: (m) => m.state.variables as Change })
  .reduce<IndexerView>((y, { own, skip, use, noCap, ...c }) => ({ ...y, ...c as Partial<IndexerView>, ...(own && { goal: { ...y.goal, ...own } }) }), x);

/** One change to one indexer. It counts at once. Whoever draws the switch says what went wrong (error). */
export function useChange(id: string) {
  const show = async (x: IndexerView) => {
    await keep<IndexerView[]>(['indexers'], (all) => all?.map((y) => (y.id === x.id ? x : y)));
    await keep<IndexerPage>(['indexers', 'one', id], (page) => page && { ...page, indexer: x });
  };
  return useMutation({ mutationKey: changes(id), scope: { id: changes(id).join(' ') }, mutationFn: (change: Change) => api<IndexerView>('PATCH', `/indexers/${at(id)}`, change), onSuccess: show });
}

export async function remove(id: string) {
  await queries.cancelQueries({ queryKey: ['indexers'], exact: true });
  queries.setQueryData<IndexerView[]>(['indexers'], (all) => all?.filter((x) => x.id !== id));
  return api('DELETE', `/indexers/${at(id)}`).finally(() => queries.invalidateQueries({ queryKey: ['indexers'] }));
}

// ---------- Words ----------

export const kindOf = (s: { protocol: string }) => (s.protocol === 'usenet' ? 'Usenet' : 'Torrents');
export const ACCESS = { open: 'open to everyone', free: 'free account', members: 'members only' } as const;
export const cap = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
/** A site in a few words. */
export const about = (s: SiteView, language: boolean) => `${s.text || cap([s.movies && 'movies', s.series && 'series'].filter(Boolean).join(' and '))}${language && s.language ? `, ${s.language}` : ''}. ${kindOf(s)}, ${ACCESS[s.access]}`;
export const credit = ({ from }: SiteListView) => (from ? `It comes from the public site files of the ${from.name} project. movo isn't connected to it.` : '');
export const iconOf = (s: SiteView): IconName => (s.how === 'feed' ? 'rss' : s.protocol === 'usenet' ? 'server' : 'indexers');
export const host = (address: string) => address.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
export const secs = (ms: number) => `${(Math.max(ms, 50) / 1000).toFixed(1)} s`;
export const num = (n: number) => n.toLocaleString('en-US');
export const agoLow = (when: string) => { const t = ago(when); return `${t.charAt(0).toLowerCase()}${t.slice(1)}`; };

const TIMES: Record<number, string> = { 1: 'as much as you took', 1.5: 'one and a half times what you took', 2: 'twice what you took', 3: 'three times what you took' }, days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
export const goalText = ({ ratio, days: d }: ShareRule) => {
  const back = ratio != null && `you gave back ${TIMES[ratio] ?? `${ratio} times what you took`}`;
  return back && d != null ? `until ${back}, or ${days(d)}` : back ? `until ${back}` : d != null ? `for ${days(d)}` : 'as long as you like';
};

/** What is wrong, in a word. Its sentences and its button come from the server. */
export const TROUBLE: Record<TroubleKind, { tone: Tone; tag: string; icon: IconName }> = {
  key: { tone: 'need', tag: 'Key refused', icon: 'key' }, cookie: { tone: 'need', tag: 'Cookie ran out', icon: 'cookie' }, signIn: { tone: 'need', tag: 'Stopped', icon: 'lock' }, code: { tone: 'need', tag: 'Wants a code', icon: 'phone' }, locked: { tone: 'need', tag: 'Stopped', icon: 'lock' },
  moved: { tone: 'need', tag: 'Moved', icon: 'globe' }, page: { tone: 'fail', tag: "Can't be read", icon: 'warn' }, limit: { tone: 'need', tag: 'Limit reached', icon: 'clock' }, down: { tone: 'fail', tag: 'Not working', icon: 'warn' },
};
/** Only a new try can tell: nothing has to be typed first. */
export const triesAgain = (x: IndexerView) => x.trouble?.act === 'Test again';
/** Only a computer's browser shows a cookie. */
export const needsComputer = (x: IndexerView) => !x.helper && (x.byCookie || x.site.way === 'cookie');
export { problem };
