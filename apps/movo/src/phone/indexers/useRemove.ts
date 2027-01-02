import { useMutation } from '@tanstack/react-query';
import { remove } from '@/api/indexers';
import type { IndexerView } from '@/api/types';
import { ask, short, toast, wentWrong } from '@/kit';

/** Takes an indexer out, after one question. after: where to go when it is gone. */
export function useRemove(x: IndexerView, after: () => void) {
  // It leaves the list at once, and its page with it. So what goes wrong has no place there
  const gone = () => { after(); toast(`${short(x.name)} removed`); }, drop = useMutation({ mutationFn: () => remove(x.id), onSuccess: gone, onError: (e) => wentWrong(e, `movo couldn't remove ${short(x.name)}`, () => remove(x.id).then(gone)) });
  const press = async () => { if (await ask({ title: `Remove ${x.name}?`, text: x.site.way === 'nothing' ? "movo won't ask it any more. What came from it stays." : "movo forgets the sign-in and won't ask it any more. What came from it stays.", ok: 'Remove', danger: true })) drop.mutate(); };
  return { press: () => void press(), busy: drop.isPending };
}
