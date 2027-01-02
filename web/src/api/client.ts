import { QueryClient } from '@tanstack/react-query';

/** What the server says when it can't do something. `message` is a sentence for the person, `field` names the field it is about. */
export class ApiProblem extends Error {
  constructor(readonly code: string, message: string, readonly field: string | null = null, readonly status = 0) {
    super(message);
  }
}

export const queries = new QueryClient({
  defaultOptions: {
    // movo is on the home network, so a browser that says it is offline may still reach it. Try, and say so when it fails
    mutations: { networkMode: 'always' },
    queries: {
      networkMode: 'always',
      // Changes arrive by themselves (live.ts). This is for the moments without that connection
      staleTime: 30_000,
      // Only what may be over in a second is worth asking again
      // Short pauses: after a press the button waits until its page is up to date, also when that fails
      retryDelay: (tries) => 300 * 2 ** tries,
      retry: (tries, e) => tries < 2 && !(e instanceof ApiProblem && e.status >= 400 && e.status < 500),
    },
  },
});

/**
 * What the server answered to a change is what the page shows next. An answer from before the change may still be on its way: it would take the change back
 * on the page, and nobody would know why. So that one is dropped and asked for again. Use this and never setQueryData for something the server may also send by itself.
 */
export async function keep<T>(queryKey: readonly string[], now: T | ((before: T | undefined) => T | undefined)) {
  const one = { queryKey, exact: true }, asked = queries.isFetching(one) > 0;
  await queries.cancelQueries(one);
  queries.setQueryData<T>(queryKey, now as T);
  if (asked) void queries.invalidateQueries(one);
}

/** api<PersonView[]>('GET', '/people'). The header tells the server that the question comes from movo's own page. A Blob as the body goes as it is. `headers` is for what must not stand in an address, such as the code from movo's window. With a `signal` the question can be taken back. */
export async function api<T = void>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: `/${string}`, body?: unknown, headers?: Record<string, string>, signal?: AbortSignal): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch(`/api${path}`, {
      method,
      signal,
      headers: { ...headers, 'X-Movo': '1', ...(body === undefined ? {} : { 'Content-Type': body instanceof Blob ? 'application/octet-stream' : 'application/json' }) },
      body: body === undefined || body instanceof Blob ? body : JSON.stringify(body),
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ApiProblem('offline', "movo doesn't answer. Check that it runs, then try again.");
  }

  // The session is over: ask who is signed in, and App shows the sign-in page
  if (answer.status === 401 && path !== '/me') void queries.invalidateQueries({ queryKey: ['me'] });

  const text = await answer.text();
  const data = read(text);
  if (!answer.ok) {
    const { code, message, field } = (data ?? {}) as { code?: string; message?: string; field?: string };
    throw new ApiProblem(code ?? 'unknown', message ?? "movo couldn't do that. Its log says more.", field ?? null, answer.status);
  }
  if (data === undefined) throw new ApiProblem('unknown', "movo's answer made no sense. Is it the same version as this page?", null, answer.status);
  return data as T;
}

/** A question that changes with what somebody types or chooses. Once nobody waits for it any more it stops, here and on the server: `queryFn: ({ signal }) => ask(path, signal)`. */
export const ask = <T,>(path: `/${string}`, signal: AbortSignal) => api<T>('GET', path, undefined, undefined, signal);

function read(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return undefined;
  }
}

/** The message for one field, or for no field in particular when `field` is left out. */
export function problem(error: unknown, field: string | null = null): string | undefined {
  if (!error) return undefined;
  if (!(error instanceof ApiProblem)) return field ? undefined : 'Something went wrong on this page.';
  return error.field === field ? error.message : undefined;
}
