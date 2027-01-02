import type { PersonView } from './types';

/**
 * What came back from signing in or joining. A movo that knows apps answers with the person and a token, because the app said which device it is. An older
 * one (0.2.0) leaves that out of account and gives the sign-in as a cookie, as it does for a browser. Null: it let somebody in, and the app can't tell how.
 */
export function readLetIn(data: unknown, headers: Headers): { person: PersonView; token: string } | null {
  const d = (data ?? {}) as { person?: PersonView; token?: string } & Partial<PersonView>;
  const person = d.person ?? (d.id ? (d as PersonView) : null), cookie = /(?:^|[,;\s])movo=([^;,\s]+)/.exec(headers.get('set-cookie') ?? '')?.[1];
  const token = d.token ?? (cookie && decodeURIComponent(cookie));
  return person && token ? { person, token } : null;
}
