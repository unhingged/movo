import { runs, usePerson } from '../../api/me';
import { Button } from '../../kit';
import { useTitleAsk } from './api';
import { useGaps } from './TitleAction';

/** One missing episode, in its row. With an open request the row says "Missing" or how far it is instead. */
export default function TitleEpisode({ titleId, number, season }: { titleId: string; season: number; number: number }) {
  const admin = runs(usePerson()), t = useTitleAsk(titleId, true).data, gaps = useGaps(t);
  if (!t?.mayAsk || t.request) return null;
  return <Button busy={gaps.busy} label={`${admin ? 'Look for' : 'Ask for'} episode ${number}`} onClick={() => gaps.get([{ season, number }])}>{admin ? 'Look for it' : 'Ask for it'}</Button>;
}
