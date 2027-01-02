import { useMutation, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api, ApiProblem, keep, queries, usePerson } from '../api/client';
import { meKey } from '../api/homes';
import { knowPeople, session } from '../api/session';
import type { AccountView, Me, PersonView, PictureForm, TakenPictures } from '../api/types';
import { canChoose, holders, regular } from './regulars';
import { useWorn, wear } from './wish';

/* Which picture somebody has, and who has the others. The keys and the rules are those of the web app. Only you choose, and only for yourself. */

const CHOOSE = ['people', 'picture'];
/** Everybody else's in this movo. Everybody may ask, also somebody who sees nobody's page. */
export const useTaken = (id: string | undefined, on: boolean) => useQuery({ queryKey: ['people', 'pictures', id ?? ''], queryFn: () => api<TakenPictures>('GET', '/account/pictures'), enabled: on && !!id });
/** movo has it: it stays with this person in everything that was asked already, and in their seat on this device. */
async function kept(id: string, picture: string | null) {
  const be = (p: PersonView) => (p.id === id ? { ...p, picture } : p);
  await Promise.all([
    keep<Me>(meKey(session()) as unknown as string[], (m) => m && { ...m, person: m.person && be(m.person) }),
    keep<AccountView>(['people', 'account', id], (a) => a && { ...a, person: be(a.person) }),
    keep<PersonView[]>(['people'], (all) => all?.map(be)),
  ]);
  const me = session().seats.find((s) => s.id === id);
  if (me) knowPeople([{ id, name: me.name, picture }]);
}
const again = () => { for (const key of ['people', 'me', 'requests']) void queries.invalidateQueries({ queryKey: [key] }); };

/**
 * To choose a picture: which one it is now, who has which, and what to do. Several presses in a row go out one after the other, and the last one counts.
 * later: the face changes only after this, when movo has it already. The TV goes back to the account first, so that it can be seen there.
 */
export function useChoosing(later?: () => Promise<void>) {
  const me = usePerson(), can = canChoose(me), taken = useTaken(me.id, can).data?.taken, held = useMemo(() => holders(taken), [taken]), worn = useWorn(me), now = regular(worn)?.id ?? null, last = () => queries.isMutating({ mutationKey: CHOOSE }) < 2;
  const save = useMutation({
    mutationKey: CHOOSE, scope: { id: 'picture' },
    mutationFn: (picture: string | null) => api('PUT', '/account/picture', { picture } satisfies PictureForm),
    onMutate: (picture) => wear({ id: me.id, picture: later ? (me.picture ?? null) : picture }),
    onSuccess: async (_, picture) => { await later?.(); await kept(me.id, picture); if (last()) { wear(null); again(); } },
    // Somebody was faster, or movo doesn't answer: the face is what it was, and what is asked again shows who has it now
    onError: () => { if (last()) wear(null); again(); },
  });
  return { me, can, now, held, /** Whether it is really the letter, and not a picture that this app doesn't know */ bare: worn == null, save, wrong: save.error instanceof ApiProblem ? save.error.message : save.error ? 'Something went wrong on this screen.' : undefined };
}
