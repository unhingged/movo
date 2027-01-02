import { api, ApiProblem, call, queries } from './client';
import { DEVICE } from './device';
import { readLetIn } from './let-in';
import { knowKey, session, sitDown, standUp, token } from './session';
import { keyOf } from './who';
import type { DoorView, InviteOffer, JoinedView, JoinForm, Me, NewPasswordDone, PairStart, PairView, PersonView } from './types';

/** Sent with every sign-in: movo writes it into the person's list of devices, and gives a token instead of a browser's cookie. */
const device = { kind: DEVICE.kind, name: DEVICE.name };

/** Somebody else's screens are never shown for a moment. base: the movo that let them in. Whoever went back to another home before it answered isn't signed in anywhere, and that movo forgets it again. */
async function enter(base: string, person: PersonView, t: string, key?: unknown) {
  if (session().base === base) queries.clear();
  // Somebody signed in anew: from now on the key that is there now is the one that counts, also after movo was set up anew
  if (await sitDown(person, t, base)) { const k = keyOf(key); if (k) knowKey(k); return person; }
  void call('DELETE', '/session', { base, as: t, quick: true }).catch(() => {});
  throw new ApiProblem('stopped', 'That was stopped.');
}
/** Asks the movo that is open to let somebody in, with what they typed. */
async function letIn(method: 'POST', path: `/${string}`, body: unknown) {
  const base = session().base ?? '', { data, headers } = await call(method, path, { base, body, as: null }), r = readLetIn(data, headers);
  if (!r) throw new ApiProblem('unknown', 'movo let you in but gave no sign-in for this app. Is it the same version as this app?');
  await enter(base, r.person, r.token, (data as { key?: unknown } | null)?.key);
  return { data, person: r.person };
}

/** Asks an address whether movo is there. Any other answer is as good as none. */
export async function isMovo(base: string, signal?: AbortSignal): Promise<Me | null> {
  try {
    const { data } = await call('GET', '/me', { base, as: null, quick: true, signal });
    const me = data as Partial<Me> | null;
    return me && typeof me.setupDone === 'boolean' && typeof me.version === 'string' ? (me as Me) : null;
  } catch { return null; }
}

export const door = () => api<DoorView>('GET', '/session', undefined, { as: null });

export const signIn = async (name: string, password: string) => (await letIn('POST', '/session', { name, password, device })).person;

export const openInvite = (secret: string) => api<InviteOffer>('POST', '/invites/open', { secret }, { as: null });
export async function join(form: Omit<JoinForm, 'device' | 'picture'> & Partial<Pick<JoinForm, 'picture'>>) {
  return (await letIn('POST', '/invites/join', { ...form, device })).data as JoinedView;
}

/** The answer is the same whether or not there is such an account. */
export const askForNewPassword = (name: string) => api('POST', '/password/forgot', { name }, { as: null });

/** With the code of a new password: it is saved, every other device is signed out, and this one is let in. */
export async function saveNewPassword(secret: string, password: string) {
  return (await letIn('POST', '/password', { secret, password })).data as NewPasswordDone;
}

/** movo forgets this device, and the device forgets the person. Without movo it is only the second. */
export async function signOut() {
  const { base } = session(), t = token();
  await standUp();
  queries.clear();
  if (base && t) await call('DELETE', '/session', { base, as: t, quick: true }).catch(() => {});
}

// ---------- A TV signs in with a code ----------

export const askForCode = () => api<PairStart>('POST', '/pair', { kind: DEVICE.kind, name: DEVICE.name }, { as: null });
/** Null while nobody has said yes. */
export async function codeAnswered(ticket: string): Promise<PersonView | 'late' | null> {
  const base = session().base ?? '', a = await api<PairView>('GET', `/pair/${encodeURIComponent(ticket)}`, undefined, { as: null });
  if (a.state !== 'yes' || !a.token) return a.state === 'late' ? 'late' : null;
  const { data } = await call('GET', '/me', { base, as: a.token }), person = (data as Me).person;
  if (!person) return 'late';
  return enter(base, person, a.token, (data as { key?: unknown }).key);
}

/** On a TV with several people: one of them is signed out here, whoever that is. movo is told with their own sign-in. */
export async function signOutOf(id: string) {
  const { base, seats } = session(), t = seats.find((s) => s.id === id)?.token;
  await standUp(id);
  queries.clear();
  if (base && t) await call('DELETE', '/session', { base, as: t, quick: true }).catch(() => {});
}
