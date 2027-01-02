import type { NoteView, RequestLists } from '@/api/types';

/** Somebody asked for something, and there is an answer by now: then the message says so, and doesn't ask again. The request may be gone, and so may all of them. */
export function answered(n: Pick<NoteView, 'kind' | 'link'>, lists: RequestLists | undefined): '' | 'Declined' | 'Approved' {
  const id = n.kind === 'asked' && lists ? n.link?.match(/^\/requests\/([^/?#]+)/)?.[1] : undefined;
  if (!id) return '';
  const r = [lists!.waiting, lists!.moving, lists!.ready, lists!.declined].flatMap((g) => g.lines).find((x) => x.id === decodeURIComponent(id));
  return !r || r.state === 'asked' || r.more ? '' : r.state === 'declined' ? 'Declined' : 'Approved';
}
