import { useMutation, useMutationState, useQuery } from '@tanstack/react-query';
import { api, keep, queries } from '../../api/client';
import { runs, useMe, usePerson } from '../../api/me';
import type { AccountView, DoorView, InviteView, Limit, Me, PersonPage, PersonView, PictureForm, Reach, Role, SetupView, SignedInDevice, TakenPictures } from '../../api/types';
import { ago, many } from '../../kit';

const useRuns = () => runs(useMe().data?.person);
export const usePeople = () => useQuery({ queryKey: ['people'], queryFn: () => api<PersonView[]>('GET', '/people'), enabled: useRuns() });
export const useInvites = () => useQuery({ queryKey: ['invites'], queryFn: () => api<InviteView[]>('GET', '/invites'), enabled: useRuns() });
export const usePersonPage = (id: string) => useQuery({ queryKey: ['people', id], queryFn: () => api<PersonPage>('GET', `/people/${encodeURIComponent(id)}`) });
/** How much people may still ask for. It changes with every request and with their limit, so it is asked again after both. */
export const useLeft = () => useQuery({ queryKey: ['requests', 'left', usePeople().dataUpdatedAt], queryFn: () => api<Record<string, number>>('GET', '/people/left'), enabled: useRuns(), placeholderData: (before) => before });

/** Somebody is signed in now. What this browser still knows is from whoever used it before, so it goes. */
export function cameIn() {
  queries.removeQueries({ type: 'inactive', predicate: (q) => q.queryKey[0] !== 'me' });
  return queries.invalidateQueries({ queryKey: ['me'] });
}

/** Not under 'me': its answer to somebody who was just signed out would ask for 'me' again, over and over. */
export const useAccount = () => useQuery({ queryKey: ['people', 'account', usePerson().id], queryFn: () => api<AccountView>('GET', '/account') });

/** The pictures of everybody else here, and whose they are. */
export const useTaken = (enabled = true) => useQuery({ queryKey: ['people', 'pictures', usePerson().id], queryFn: () => api<TakenPictures>('GET', '/account/pictures'), enabled }).data?.taken ?? [];

const PICTURE = ['people', 'picture'];
/** Your own picture. A press counts at once, so the one that is on its way to the server is shown already. is: null for the letter, and undefined on an older movo, which has no pictures. */
export function usePicture() {
  const me = usePerson(), coming = useMutationState({ filters: { mutationKey: PICTURE, status: 'pending' }, select: (m) => m.state.variables as string | null });
  const put = <T extends { person: PersonView | null }>(key: string[], picture: string | null) => keep<T>(key, (now) => now?.person ? { ...now, person: { ...now.person, picture } } : now);
  const save = useMutation({
    mutationKey: PICTURE, scope: { id: PICTURE.join(' ') },
    mutationFn: (picture: string | null) => api('PUT', '/account/picture', { picture } satisfies PictureForm),
    onSuccess: (_, picture) => Promise.all([put<Me>(['me'], picture), put<AccountView>(['people', 'account', me.id], picture)]),
    // Somebody was faster: the grid has to say who
    onError: () => queries.invalidateQueries({ queryKey: ['people', 'pictures'] }),
  });
  return { is: coming.length ? coming.at(-1)! : (me.picture as string | null | undefined), save };
}
/** What works in front of the door. */
export const useDoor = () => useQuery({ queryKey: ['me', 'door'], queryFn: () => api<DoorView>('GET', '/session') });

/** Only the owner hears where the guide stopped, so the answer belongs to whoever asked. */
export const useSetup = (enabled = true) => useQuery({ queryKey: ['me', 'setup', useMe().data?.person?.id], queryFn: () => api<SetupView>('GET', '/setup'), enabled });

export const useOwned = () => !!useMe().data?.person;
export function useHousehold() {
  const people = usePeople().data?.length ?? 0, invites = useInvites().data?.length ?? 0;
  return people > 1 || invites > 0;
}

/** Each role: what it is called, what it may do, how it is said to the person who has it, and how to somebody else. */
export const ROLE: Record<Role, { name: string; can: string; mine: string; a: string }> = {
  owner: { name: 'Owner', can: 'Everything, including who else runs movo.', mine: 'Runs this server', a: 'the owner' },
  admin: { name: 'Admin', can: 'Approves requests, fixes downloads, changes settings.', mine: 'Helps run this server', a: 'an admin' },
  member: { name: 'Member', can: 'Looks around, asks for titles and follows them.', mine: 'Can ask and watch', a: 'a member' },
  viewer: { name: 'Viewer', can: "Looks around and opens titles. Can't ask.", mine: 'Can look around and watch', a: 'a viewer' },
};

export const limitText = (limit: Limit | null) => (limit ? `${many(limit.count, 'request')} a ${limit.per}` : 'No limit');
/** left is missing until Requests has counted. */
export const mayAsk = (p: PersonView, left?: number) => (p.role === 'viewer' ? "Can't ask" : !p.limit || p.role !== 'member' ? 'No limit' : left === undefined ? limitText(p.limit) : `${left} of ${p.limit.count} requests left this ${p.limit.per}`);

/** "just now" and "4 min ago", in the middle of a sentence. */
export const low = (at: string) => ago(at).toLowerCase();

/** Several devices can be in use at the same time. */
export const inUse = (d: SignedInDevice) => d.here || ago(d.seenAt) === 'Just now';

/** The secret of a link stands behind the #, where no server sees it. */
export const secretHere = () => location.hash.slice(1);

/** Where a link works. The invite says home in its own words. */
export const WORKS: Record<Reach, string> = {
  anywhere: 'The link works from anywhere.',
  home: 'The link works at home, on the same Wi-Fi as movo.',
  here: "movo only answers on this computer. Start it with --listen any, and phones and other computers at home can reach it too.",
  unknown: "You have movo open at localhost, and on a phone that means the phone itself.",
};
