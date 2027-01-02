import { useLocalSearchParams } from 'expo-router';
import { useSubs, useTitleSubs } from '@/api/subs';
import { Load, Note, Sheet } from '@/kit';
import { Windows, type On } from '@/phone/find/subs/windows';
import { useSeen } from '@/phone/find/top';

/** The subtitles of one title. ?id=…&on=one&lang=hu, and season=1&episode=3 for one episode. */
export default function SubtitlesSheet() {
  const { id = '', on = 'all', lang, season, episode } = useLocalSearchParams<{ id: string; on?: On; lang?: string; season?: string; episode?: string }>(), x = useSeen(id), t = useTitleSubs(id), v = useSubs();
  if (x) return <Windows t={x.t} seen={x.seen} from={{ on, lang, spot: season && episode ? { season: Number(season), episode: Number(episode) } : null }} />;
  return <Sheet title="Subtitles" cancel="Done"><Load of={t.data ? v : t}>{() => <Note title="There are no subtitles for this yet">They come with the film, or movo gets them once it is here.</Note>}</Load></Sheet>;
}
