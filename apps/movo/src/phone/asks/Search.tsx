import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { api, problem } from '@/api/client';
import type { SearchView, TitleKind } from '@/api/types';
import { Button, Field, Note } from '@/kit';
import { many, T } from '@/look';
import { card, type Ask, type One } from './model';
import { Picks } from './answers';

const useSearch = (q: string, kind?: TitleKind) => useQuery({ queryKey: ['titles', 'search', q, kind], queryFn: () => api<SearchView>('GET', `/discover/search?q=${encodeURIComponent(q)}${kind ? `&kind=${kind}` : ''}`), enabled: !!q, placeholderData: keepPreviousData });

/** Finds the right title. It starts with what movo read in the name, so the right one is often there before anybody has typed. */
export function Search({ q, no, onPick }: { q: Ask; no: boolean; onPick: (t: One) => void }) {
  const { name, year, season } = q.read, [text, setText] = useState([name, year, season !== null && `season ${season}`].filter(Boolean).join(' ')), [words, setWords] = useState(text.trim());
  useEffect(() => { const wait = setTimeout(() => setWords(text.trim()), 300); return () => clearTimeout(wait); }, [text]);
  const found = useSearch(words, q.f?.kind), s = found.data;
  // The ones somebody just said no to aren't offered again
  const not = q.f?.was ? [q.f.was] : no ? (q.mode === 'which' ? q.titles : q.title ? [q.title] : []).map((t) => t.id) : [], all = (s?.titles.length ? s.titles : s?.near ?? []).filter((t) => !not.includes(t.id)).slice(0, 6).map(card), nearest = !s?.titles.length && all.length > 0;
  const heard = !words ? 'Type a title. A year or a season helps.' : !s || found.isPlaceholderData ? 'Looking in the movie database' : nearest ? `Nothing matches "${words}". The nearest titles` : !all.length ? `Nothing ${no ? 'else ' : ''}is called "${words}". Check the spelling, or try the original title.`
    : s.instead ? `Showing results for ${s.instead}` : `${many(all.length, 'title')}${s.called ? `. Also called ${s.called}` : ''}`;
  return (
    <View style={{ marginTop: 24 }}>
      <Field label="Search for the title" value={text} onChange={setText} hint="Movie or series" go="search" onGo={() => setWords(text.trim())} />
      {found.error && words ? <Note tone="need" title="The search didn't work">{problem(found.error)}</Note> : (
        <>
          <T tone="label2" accessibilityLiveRegion="polite" style={{ marginTop: -7, marginBottom: 20 }}>{heard}</T>
          {!!s?.meant && !s.instead && !nearest && <Button plain onPress={() => setText(s.meant!)} style={{ alignSelf: 'flex-start' }}>{`Did you mean ${s.meant}?`}</Button>}
          {!!words && all.length > 0 && <Picks of={all} label="Titles" onPick={onPick} />}
        </>
      )}
    </View>
  );
}
