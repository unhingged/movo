import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { watch } from '@/tv/go';

/** /player?id=m-129, or with season and episode. from: seconds, otherwise where this person stopped. Only a way in from outside: the film lies over the pages. */
export default function Screen() {
  const { id = '', season, episode, from } = useLocalSearchParams<{ id: string; season?: string; episode?: string; from?: string }>(), router = useRouter(), number = (x?: string) => (x ? Number(x) : undefined);
  useEffect(() => { router.replace('/'); if (id) watch(id, { season: number(season), episode: number(episode), from: number(from) }); }, []);
  return null;
}
