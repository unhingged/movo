import { useQuery } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import { AppState, Platform } from 'react-native';
import { near } from './address';
import { forgetWays, otherWay, over, type Said } from './beside';
import { Patient } from './breaks';
import { DEVICE } from './device';
import { ended } from './ended';
import { meKey } from './homes';
import { TIMES } from './lost';
import { onNet } from './net';
import { begins, forgetWay, here, noAnswer, slow, wayNow } from './reach';
import { secondLook } from './second-look';
import { knowKey, onSession, session, token, useSession } from './session';
import { answers, behind, signOf, type Sign } from './signs';
import type { Me, PersonView, Role } from './types';
import { keyOf, letters, signed, words, type Key } from './who';

export { knock, useReach, type Reach } from './reach';

/** What the server says when it can't do something. `message` is a sentence for the person, `field` names the field it is about. */
export class ApiProblem extends Error {
  constructor(readonly code: string, message: string, readonly field: string | null = null, readonly status = 0, /** What the device says about a question without an answer from movo (signs.ts) */ readonly sign: Sign | 'unsure' | null = null) {
    super(message);
  }
}

/** Nobody answered, or only something in front of movo. The app asks again by itself. */
export const passes = (e: unknown) => e instanceof ApiProblem && e.code === 'offline';

export const queries = new Patient({
  defaultOptions: {
    // Whether the device thinks it is online says nothing about movo at home. Try, and say so when it fails
    mutations: { networkMode: 'always' },
    queries: {
      networkMode: 'always',
      // Changes arrive by themselves (live.ts). This is for the moments without that connection
      staleTime: 30_000,
      // Whoever comes back to the app: live.ts asks what they see, and not everything at once
      refetchOnWindowFocus: false,
      retryDelay: (tries) => 300 * 2 ** tries,
      retry: (tries, e) => tries < 2 && !(e instanceof ApiProblem && ((e.status >= 400 && e.status < 500) || e.code === 'offline')),
    },
  },
}, () => !!wayNow().lost, passes);

/** Like in the web app: what the server answered to a change is what the screen shows next, and an older answer on its way can't take it back. */
export async function keep<T>(queryKey: readonly string[], now: T | ((before: T | undefined) => T | undefined)) {
  const one = { queryKey, exact: true }, asked = queries.isFetching(one) > 0;
  await queries.cancelQueries(one);
  queries.setQueryData<T>(queryKey, now as T);
  if (asked) void queries.invalidateQueries(one);
}

// ---------- Asking ----------

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
interface How { body?: unknown; headers?: Record<string, string>; /** Another movo than the one that is saved, or somebody else's sign-in */ base?: string; as?: string | null; /** Give up after 5 seconds and not 30. Only for questions that nobody has started by pressing something */ quick?: boolean; /** The short question: whether movo is there depends on it (beside.ts) */ short?: boolean; signal?: AbortSignal }

/** What every question carries. A picture needs it too: see art(). */
export const papers = (as: string | null = token()): Record<string, string> => ({ 'X-Movo': '1', 'User-Agent': DEVICE.agent, ...(as ? { Authorization: `Bearer ${as}` } : {}) });

/** Something new each time, made up by the device's own chance. Expo brings that along (expo-modules-core), and a test has the one of the web. */
const once = () => { const { expo, crypto } = globalThis as { expo?: { uuidv4?: () => string }; crypto?: { randomUUID?: () => string } }, one = () => (expo?.uuidv4 ?? crypto!.randomUUID!.bind(crypto))(); return letters((one() + one()).replace(/-/g, '').match(/../g)!.map((x) => parseInt(x, 16))); };
/**
 * Whether this address is the movo with that key: it signs what the app has just made up. passed: a movo answers, but it was reached by another way than this address, so somebody passed the question on, or a proxy hides the address.
 * Throws when it gives no answer at all, says that it isn't ready, or had too many questions.
 */
export async function proof(base: string, key: Key, quick = true): Promise<'yes' | 'no' | 'passed'> {
  const nonce = once();
  try {
    const { data } = await call('POST', '/server/who', { base, as: null, quick, body: { address: base, nonce } }), { signature } = (data ?? {}) as { signature?: unknown };
    return typeof signature === 'string' && signed(key, words(base, nonce), signature) ? 'yes' : 'no';
  } catch (e) {
    if (!(e instanceof ApiProblem)) throw e;
    if (e.status === 429) throw new ApiProblem('offline', e.message, null, 0, 'silence');
    if (e.status === 409) return 'passed';
    // A page that isn't movo's is "something else is there". What is left is a movo that doesn't know the question
    if (e.sign || e.status >= 500 || answers(e.status, { code: e.code })) throw e;
    return 'no';
  }
}
/** Which address has proven itself since the network was last another one, and who is asked right now. */
let proven = '', doubts = 0;
const proving = new Map<string, Promise<'yes' | 'no' | 'passed'>>();
/** With https its certificate says who it is, and a movo without a key (0.2.0) is asked as ever. */
const open = (base: string | null) => !session().key || base !== session().base || !base?.startsWith('http://') || proven === base;
/** The network may be another one: the same number can be somebody else's movo there. ask: at once, so that nothing has to wait for it. */
const doubt = (ask: boolean) => { proven = ''; doubts++; proving.clear(); const { base, now } = session(); if (ask && now && !open(base)) void sure(base!, false).catch(() => {}); };
/** Before a sign-in goes to an address without https. patient: somebody pressed something and has the time of that question. It isn't asked again until the network changes, the app was away, or a question got no answer. */
async function sure(base: string, patient: boolean) {
  const { key } = session();
  if (!key || open(base)) return;
  const name = `${base} ${patient}`, turn = doubts, asked = proving.get(name) ?? proof(base, key, !patient);
  proving.set(name, asked);
  let is: 'yes' | 'no' | 'passed';
  try { is = await asked; } finally { if (proving.get(name) === asked) proving.delete(name); }
  if (is !== 'yes') throw new ApiProblem('offline', "Something else answers there. Your sign-in wasn't sent.", null, 0, 'stranger');
  if (turn === doubts) proven = base; else await sure(base, patient);
}
/** For whatever carries the sign-in without asking through this file: the live connection, a film. Wait for it before every new connection. Throws when this isn't the movo that is known here. */
export const mayCarry = () => sure(session().base ?? '', true);

const NOBODY = "movo doesn't answer. Check that it runs, then try again.";
/** Apple's devices. On Android both ways share too much to be of use, and without https a connection that is dead fails at once. */
const TWO = Platform.OS === 'ios';
/** Whether fetch gets an answer again. movo knows this one by heart, and it carries no sign-in. */
async function works(base: string) {
  const stop = new AbortController(), late = setTimeout(() => stop.abort(), 30_000);
  try { await (await fetch(`${base}/api/server/hello`, { credentials: 'omit', signal: stop.signal, headers: papers(null) })).text(); } finally { clearTimeout(late); }
}
/** The answer as it came. Only for signing in, which has to read a header. */
export async function call(method: Method, path: `/${string}`, { body, headers, base = session().base ?? '', as = token(), quick, short, signal }: How = {}): Promise<{ data: unknown; headers: Headers }> {
  if (as) await sure(base, !quick);
  const stop = new AbortController(), late = setTimeout(() => stop.abort(), quick ? TIMES.EACH : 30_000), end = () => stop.abort();
  // It may have been taken back while the address was proven
  if (signal?.aborted) end(); else signal?.addEventListener('abort', end);
  let answer: Said;
  try {
    // The cookie is for browsers. Here the sign-in lies in the device's safe
    const url = `${base}/api${path}`, all = { ...papers(as), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }, sent = body === undefined ? undefined : JSON.stringify(body);
    const first = async (): Promise<Said> => {
      const a = await fetch(url, { method, credentials: 'omit', signal: stop.signal, headers: all, body: sent });
      return { status: a.status, ok: a.ok, headers: a.headers, text: await a.text() };
    };
    answer = await (TWO && base.startsWith('https://') ? over({ base, what: short ? 'short' : method === 'GET' ? 'reads' : 'writes', first, other: () => otherWay(method, url, all, sent, stop.signal), stop: end, probe: () => works(base) }) : first());
  } catch (e) {
    if (signal?.aborted) throw new ApiProblem('stopped', 'That was stopped.');
    throw new ApiProblem('offline', NOBODY, null, 0, stop.signal.aborted ? 'silence' : signOf(e instanceof Error ? e.message : ''));
  } finally { clearTimeout(late); signal?.removeEventListener('abort', end); }

  const { text } = answer;
  let data: unknown;
  try { data = text ? JSON.parse(text) : null; } catch { data = undefined; }
  if (!answer.ok) {
    const { code, message, field } = (data ?? {}) as { code?: string; message?: string; field?: string };
    // A proxy answers for a movo that is off. For everybody that is the same as no answer at all, also for whoever has just pressed something
    if (behind(answer.status, code)) throw new ApiProblem('offline', NOBODY, null, answer.status, 'other');
    throw new ApiProblem(typeof code === 'string' ? code : 'unknown', message ?? "movo couldn't do that. Its log says more.", field ?? null, answer.status, typeof code === 'string' ? null : 'other');
  }
  if (data === undefined) throw new ApiProblem('unknown', "movo's answer made no sense. Is it the same version as this app?", null, answer.status, 'other');
  return { data, headers: answer.headers };
}

/** So long a question may take before movo is asked, with a short one beside it, whether it is still there. */
const SLOW = 2000;
/** Asks, and tells reach.ts what it says about movo. */
async function told<T>(asks: () => Promise<T>, patient: boolean): Promise<T> {
  const by = token(), { base } = session(), still = () => session().base === base, /* An answer of the home before says nothing about this one */ since = Date.now(), long = patient ? setTimeout(() => { if (still()) slow(since); }, SLOW) : undefined;
  try {
    const data = await asks();
    // Somebody is in another home by now: nothing of this answer may be remembered there
    if (!still()) throw new ApiProblem('stopped', 'That was stopped.');
    here();
    return data;
  } catch (e) {
    if (!(e instanceof ApiProblem)) throw e;
    // A page of a proxy or a router isn't an answer of movo, and a movo that is starting isn't ready for any question
    if (still()) { const sign = e.sign ?? (e.status ? answers(e.status, { code: e.code }) : null); if (sign) noAnswer(sign === 'unsure' ? 'silence' : sign, since); else if (e.status && patient) here(); }
    // The sign-in is over: only when movo itself says so, and not a proxy that wants a password of its own, and when nobody has signed in anew since
    if (e.status === 401 && !e.sign && by && by === token()) { await ended(); queries.clear(); }
    throw e;
  } finally { clearTimeout(long); }
}
/** api<PersonView[]>('GET', '/people') */
export const api = <T = void>(method: Method, path: `/${string}`, body?: unknown, how: Omit<How, 'body'> = {}): Promise<T> => told(async () => (await call(method, path, { ...how, body })).data as T, !how.quick);
/** A question that changes with what somebody types or chooses. Once nobody waits for it any more it stops, here and on the server: queryFn: ({ signal }) => ask(path, signal). */
export const ask = <T,>(path: `/${string}`, signal: AbortSignal) => api<T>('GET', path, undefined, { signal });

/** The message for one field, or for no field in particular when `field` is left out. */
export function problem(error: unknown, field: string | null = null): string | undefined {
  if (!error) return undefined;
  if (!(error instanceof ApiProblem)) return field ? undefined : 'Something went wrong on this screen.';
  return error.field === field ? error.message : undefined;
}

/**
 * A picture of movo for <Image source>: art('/art/dune/poster'). It is only given out to people who are signed in.
 * movo makes its pictures smaller, and gives that file to whoever says by name that they can open it. Android opens the large one only at its full size, which takes four times the memory, so there it comes as TMDB has it.
 */
export const art = (path: `/${string}`): { uri: string; headers: Record<string, string> } => {
  const { base } = session(), whole = DEVICE.kind.startsWith('android') && path.includes('size=large');
  return { uri: `${base}/api${path}`, headers: { ...papers(open(base) ? token() : null), ...(!whole && { Accept: 'image/avif,image/webp,image/*,*/*;q=0.8' }) } };
};

/** A title's name in its own lettering, in English like the rest of movo. A movo up to 0.3 goes by the device's language, so the question says it; the end of the address keeps older ones that a device still has away. white: the white one movo made. Only for a title of which movo says that there is one. */
export const lettering = (id: string, white = false) => { const { uri, headers } = art(`/art/${encodeURIComponent(id)}/lettering?in=en${white ? '&white=1' : ''}`); return { uri, headers: { ...headers, 'Accept-Language': 'en' } }; };

// ---------- Who is here ----------

/** The short question that everything begins with, and that is asked again and again while movo doesn't answer. */
const whoIsHere = ({ signal }: { signal?: AbortSignal } = {}) => told(async () => {
  const { data } = await call('GET', '/me', { quick: true, short: true, signal });
  if (answers(200, data)) throw new ApiProblem('unknown', "movo's answer made no sense. Is it the same version as this app?", null, 200, 'other');
  // Only the first one. A key that is known stays until somebody signs in here anew, whatever this answer says
  const key = keyOf((data as { key?: unknown }).key);
  if (key && (data as Me).person && !session().key) knowKey(key);
  return data as Me;
}, false);
const me = () => ({ queryKey: meKey(session()), queryFn: whoIsHere, retry: false }) as const;
/** asks: false only listens, and leaves it to others to ask. */
export const useMe = (asks = true) => useQuery({ queryKey: meKey(useSession()), queryFn: whoIsHere, retry: false, enabled: asks });
/** Whoever it was when movo last answered, without asking anew. For pages that show because it doesn't answer: a new question there would take them away again. */
export const lastMe = () => queries.getQueryData<Me>(meKey(session()));
/** For whom the screens were opened (shell.tsx). When movo says that a sign-in is over, a screen that is built right then hears it before the screens are taken away, and it would have nobody. */
const For = createContext<PersonView | null>(null);
export const Opened = For.Provider;
/** The person who is signed in. Only on screens that need one, which is every one but the door. */
export function usePerson(): PersonView {
  const opened = useContext(For), person = useMe().data?.person ?? opened;
  if (!person) throw new Error('This screen needs somebody who is signed in.');
  return person;
}
/** People who run movo: they approve, connect and repair. */
export const RUNS: Role[] = ['owner', 'admin'];
export const runs = (person: { role: Role } | null | undefined) => !!person && RUNS.includes(person.role);

onNet(forgetWays);
AppState.addEventListener('change', (s) => { if (s === 'active') forgetWays(); });

// ---------- Can movo be reached? reach.ts looks for it, and this is how it asks ----------

begins({
  apple: Platform.OS === 'ios' && !Platform.isTV,
  near: () => near(session().base),
  doubt,
  drop: () => queries.cancelQueries({ queryKey: meKey(session()) }),
  back: (all) => void queries.back(all),
  who: async () => {
    const { base } = session();
    try { await queries.fetchQuery({ ...me(), staleTime: 0 }); return null; } catch (e) {
      if (!(e instanceof ApiProblem)) return { sign: 'silence' };
      if (e.sign) return { sign: e.sign === 'unsure' ? await secondLook(base ?? '') : e.sign };
      const sign = answers(e.status, { code: e.code });
      // It answers, but not with who is here: then nothing can open, and movo's own sentence is all there is to say
      return { sign: sign ?? (e.status === 429 || !e.status ? 'silence' : 'stuck'), says: e.message };
    }
  },
});
let one = '';
onSession(() => { const next = JSON.stringify(meKey(session())); if (one && next !== one) forgetWay(); one = next; });
