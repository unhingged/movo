import { useQuery } from '@tanstack/react-query';
import { api, runs, useMe } from './client';
import { useNeeds } from './needs';
import { useNotes } from './notes';
import type { CheckCount, RequestCounts } from './types';

/** What waits for whoever runs movo: the numbers on the tabs. Downloads counts what its page shows under "Needs a look", and what waits for an answer. For everybody else, Requests counts what is new for them. The keys are the ones of the web app, so the server's messages fit. */
export function useWaits() {
  const enabled = runs(useMe().data?.person), news = useNotes().data?.unread ?? 0, stands = useNeeds().filter((n) => /^(app-|indexer-|space$)/.test(n.id)).length;
  return {
    asked: useQuery({ queryKey: ['requests', 'counts'], queryFn: () => api<RequestCounts>('GET', '/requests/counts'), enabled, select: (n) => n.waiting }).data ?? (enabled ? 0 : news),
    downloads: (useQuery({ queryKey: ['checks', 'count'], queryFn: () => api<CheckCount>('GET', '/checks/count'), enabled }).data?.waiting ?? 0) + stands,
  };
}
