/* What the places of the menu show first is asked for when the menu opens, so the one that is chosen comes with what is on it, and not as an empty page that fills a moment later. */
import { api, queries } from '@/api/client';
import { libraryQuery, type Shown } from '@/api/library';
import type { DownloadsView, RequestLists } from '@/api/types';

/** Until the menu has opened: an answer that comes then would hold its first pictures up. */
const AFTER = 150;
/** by: what the library shows now. boss: they run movo, so everybody's requests and the downloads are theirs. The same questions as the pages ask themselves, and nothing is asked again that is younger than half a minute. */
export function placesReady(by: Shown, boss: boolean) {
  const t = setTimeout(() => {
    void queries.prefetchInfiniteQuery(libraryQuery({ ...by, q: '' }));
    if (!boss) return;
    void queries.prefetchQuery({ queryKey: ['requests', 'lists', '', 50], queryFn: () => api<RequestLists>('GET', '/requests?take=50') });
    void queries.prefetchQuery({ queryKey: ['downloads'], queryFn: () => api<DownloadsView>('GET', '/downloads') });
  }, AFTER);
  return () => clearTimeout(t);
}
