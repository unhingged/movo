import { useMutation, useQuery } from '@tanstack/react-query';
import { ago, many } from '../look';
import { api, queries, runs, useMe, usePerson } from './client';
import type { AccountView, AskingForm, DoorView, InviteForm, InviteLink, InviteView, Limit, PasswordLink, PersonPage, PersonView, Reach, Role, SignedInDevice } from './types';

/* People, their invites and their devices. The keys, the rules and the words are those of the web app (web/src/slices/people), so the server's messages fit both. */

const at = encodeURIComponent;
const useRuns = () => runs(useMe().data?.person);
export const usePeople = () => useQuery({ queryKey: ['people'], queryFn: () => api<PersonView[]>('GET', '/people'), enabled: useRuns() });
export const useInvites = () => useQuery({ queryKey: ['invites'], queryFn: () => api<InviteView[]>('GET', '/invites'), enabled: useRuns() });
export const usePersonPage = (id: string) => useQuery({ queryKey: ['people', id], queryFn: () => api<PersonPage>('GET', `/people/${at(id)}`), enabled: !!id });
/** How much people may still ask for. It changes with every request and with their limit, so it is asked again after both. */
export const useLeft = () => useQuery({ queryKey: ['requests', 'left', usePeople().dataUpdatedAt], queryFn: () => api<Record<string, number>>('GET', '/people/left'), enabled: useRuns(), placeholderData: (before) => before });
/** The account of whoever is signed in, with their devices. */
export const useAccount = () => useQuery({ queryKey: ['people', 'account', usePerson().id], queryFn: () => api<AccountView>('GET', '/account') });
/** What works in front of the door: whether movo can write email, and whether people may sign in with Jellyfin. */
export const useDoorView = () => useQuery({ queryKey: ['me', 'door'], queryFn: () => api<DoorView>('GET', '/session') });

const people = () => queries.invalidateQueries({ queryKey: ['people'] }), invites = () => queries.invalidateQueries({ queryKey: ['invites'] });

export function usePersonActs(id: string) {
  const path = `/people/${at(id)}` as const;
  return {
    role: useMutation({ mutationFn: (role: Role) => api('PUT', `${path}/role`, { role }), onSuccess: people }),
    asking: useMutation({ mutationFn: (to: AskingForm) => api('PUT', `${path}/asking`, to), onSuccess: people }),
    remove: useMutation({ mutationFn: () => api('DELETE', path), onSuccess: () => { queries.removeQueries({ queryKey: ['people', id] }); return queries.invalidateQueries({ queryKey: ['people'], exact: true }); } }),
  };
}

/** Signs a device out, and back in when it was the wrong one. path: '/account/devices' or '/people/…/devices'. */
export const signDeviceOut = async (path: `/${string}`, id: string) => { await api('DELETE', `${path}/${at(id)}`); await people(); };
export const signDeviceBack = async (path: `/${string}`, id: string) => { await api('POST', `${path}/${at(id)}/undo`); await people(); };

/** It works once and for seven days, and a member may ask for five titles a week. */
export const makeInvite = async (role: Role) => { const made = await api<InviteLink>('POST', '/invites', { role, limit: role === 'member' ? { count: 5, per: 'week' } : null, skipsApproval: false, times: 1, endsAt: new Date(Date.now() + 7 * 864e5).toISOString() } satisfies InviteForm); void invites(); return made; };
export const inviteLink = (id: string) => api<InviteLink>('GET', `/invites/${at(id)}/link`);
export const inviteOff = async (id: string) => { const was = await api<InviteLink>('DELETE', `/invites/${at(id)}`); await invites(); return was.secret; };
export const inviteOn = async (id: string, secret: string) => { await api('POST', `/invites/${at(id)}/undo`, { secret }); await invites(); };
export const sendInvite = async (id: string, email: string) => { const sent = await api<InviteView>('POST', `/invites/${at(id)}/letter`, { email }); void invites(); return sent; };

export const passwordLink = (id: string) => api<PasswordLink>('POST', `/people/${at(id)}/password`);
export const sendPasswordLink = (id: string, made: PasswordLink) => api('POST', `/people/${at(id)}/password/letter`, { secret: made.link.split('#')[1], code: made.code });

/** Each role: what it is called, what it may do, how it is said to the person who has it, and how to somebody else. */
export const ROLE: Record<Role, { name: string; can: string; mine: string; a: string }> = {
  owner: { name: 'Owner', can: 'Everything, including who else runs movo.', mine: 'Runs this server', a: 'the owner' },
  admin: { name: 'Admin', can: 'Approves requests, fixes downloads, changes settings.', mine: 'Helps run this server', a: 'an admin' },
  member: { name: 'Member', can: 'Looks around, asks for titles and follows them.', mine: 'Can ask and watch', a: 'a member' },
  viewer: { name: 'Viewer', can: "Looks around and opens titles. Can't ask.", mine: 'Can look around and watch', a: 'a viewer' },
};
/** The roles somebody may give to others. */
export const rolesOf = (role: Role): Role[] => (role === 'owner' ? ['admin', 'member', 'viewer'] : ['member', 'viewer']);

export const limitText = (limit: Limit | null) => (limit ? `${many(limit.count, 'request')} a ${limit.per}` : 'No limit');
/** left is missing until movo has counted. */
export const mayAsk = (p: PersonView, left?: number) => (p.role === 'viewer' ? "Can't ask" : !p.limit || p.role !== 'member' ? 'No limit' : left === undefined ? limitText(p.limit) : `${left} of ${p.limit.count} left this ${p.limit.per}`);
/** "just now" and "4 min ago", in the middle of a sentence. */
export const low = (when: string) => ago(when).toLowerCase();
/** "once, for 7 days" */
export const works = (i: InviteView) => `${i.times === 1 ? 'once' : `${i.times} times`}, for ${many(Math.max(1, Math.round((Date.parse(i.endsAt) - Date.parse(i.madeAt)) / 864e5)), 'day')}`;
/** Several devices can be in use at the same time. */
export const inUse = (d: SignedInDevice) => d.here || ago(d.seenAt) === 'Just now';
/** Whether another device can open a link at all. */
export const leaves = (reach: Reach) => reach === 'anywhere' || reach === 'home';
/** What movo refuses too (Words.cs), so somebody knows while they type. */
export const leastOf = (role: Role) => (role === 'owner' ? 10 : 8);
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
