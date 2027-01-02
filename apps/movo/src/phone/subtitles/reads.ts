import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { problem, usePerson } from '@/api/client';
import { readLikeHome, useSaveReads } from '@/api/mine';
import type { MySubtitles, SubtitleLanguage } from '@/api/types';
import { toast } from '@/kit';
import { list } from '@/look';

/* The languages somebody reads, without a drawing. The TV draws them its own way (tv/account.tsx). */

const TEN = ['hu', 'en', 'de', 'fr', 'es', 'it', 'ro', 'sk', 'ko', 'ja'], rank = (code: string) => (TEN.includes(code) ? TEN.indexOf(code) : 99);
const inOrder = (all: SubtitleLanguage[]) => [...all].sort((a, b) => rank(a.code) - rank(b.code) || a.name.localeCompare(b.name));

export function useReads(m: MySubtitles) {
  const save = useSaveReads(), asks = usePerson().role !== 'viewer', [more, setMore] = useState(false), all = inOrder(m.all), few = all.filter((l) => TEN.includes(l.code) || m.languages.includes(l.code)), put = (to: Partial<MySubtitles>) => save.mutate({ languages: to.languages ?? m.languages, sounds: to.sounds ?? m.sounds });
  const same = useMutation({ mutationFn: (_: MySubtitles) => readLikeHome(), onSuccess: (_, was) => toast('You get what the home gets', () => save.mutateAsync({ languages: was.languages, sounds: was.sounds })) });
  return {
    wrong: problem(save.error) ?? problem(same.error), more: !more && few.length < all.length ? () => setMore(true) : null, says: `${asks ? 'movo gets these for everything you ask for. ' : ''}The home gets ${list(m.home.map((l) => l.name))} anyway.`,
    // The last one stays
    all: (more ? all : few).map(({ code, name }) => { const on = m.languages.includes(code), alone = on && m.languages.length < 2; return { code, name, on, alone, flip: () => { if (!alone) put({ languages: on ? m.languages.filter((x) => x !== code) : [...m.languages, code] }); } }; }),
    sounds: m.sounds, setSounds: (sounds: boolean) => put({ sounds }), same: m.same ? null : { busy: same.isPending, press: () => same.mutate(m) },
  };
}
/** "Hungarian and English, with sounds described" */
export const readsSay = (m?: MySubtitles) => (m ? `${list(m.languages.map((code) => m.all.find((l) => l.code === code)?.name ?? code))}${m.sounds ? ', with sounds described' : ''}` : undefined);
