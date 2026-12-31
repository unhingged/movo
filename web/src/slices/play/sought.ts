import { useCallback, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, ApiProblem, queries } from '../../api/client';
import type { PlayStart, SubtitleLook } from '../../api/types';

const at = encodeURIComponent;

/**
 * What came since the film began: the small pictures, and subtitles that somebody looked for. movo says "play/now" when there is something, and then this asks for all of it again.
 * took gets the film as it is now. Subtitles that were looked for here are chosen by themselves. Gives back how to look for a language.
 */
export function useSought(now: PlayStart | null, took: (next: PlayStart) => void, choose: (id: string, of: PlayStart) => void) {
  const sought = useRef(new Set<string>()), last = useRef({ now, took, choose }), id = now?.id;
  last.current = { now, took, choose };
  const { data } = useQuery({ queryKey: ['play/now', id], queryFn: () => api<PlayStart>('GET', `/play/${at(id!)}`), enabled: !!id, initialData: now ?? undefined, staleTime: Infinity, gcTime: 0, retry: false });
  useEffect(() => { sought.current.clear(); }, [id]);
  useEffect(() => {
    const was = last.current.now;
    // While movo changes something for this film, the answer to that says it all
    if (!data || !was || data === was || data.id !== was.id || data.url !== was.url) return;
    last.current.took(data);
    const came = data.subtitles.find((s) => s.fresh && s.language && sought.current.has(s.language) && !was.subtitles.some((x) => x.id === s.id));
    if (came) { sought.current.delete(came.language!); last.current.choose(came.id, data); }
  }, [data]);

  return useCallback((code: string) => {
    const film = last.current.now, name = film?.finds?.find((f) => f.language.code === code)?.language.name;
    if (!film || !name) return;
    const says = (state: 'looking' | 'none', why: string | null) => { const x = last.current.now; if (x?.id === film.id) last.current.took({ ...x, finds: x.finds?.map((f) => (f.language.code === code ? { ...f, state, why } : f)) ?? null }); };
    sought.current.add(name);
    says('looking', null);
    api('POST', `/subtitles/titles/${at(film.titleId)}/${at(code)}/look`, { season: film.season, episodes: film.episode === null ? null : [film.episode] } satisfies SubtitleLook)
      .then(() => queries.invalidateQueries({ queryKey: ['play/now', film.id] }))
      .catch((e: unknown) => { sought.current.delete(name); says('none', e instanceof ApiProblem ? e.message : "That didn't work."); });
  }, []);
}
