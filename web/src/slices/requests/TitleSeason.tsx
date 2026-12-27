import { useState } from 'react';
import { runs, usePerson } from '../../api/me';
import { Button } from '../../kit';
import { useTitleAsk } from './api';
import { AskFor } from './AskFor';
import { absent } from './TitleAction';

/** One season, above its episodes. The only season that isn't here has its button at the top of the page already. */
export default function TitleSeason({ titleId, season }: { titleId: string; season: number }) {
  const admin = runs(usePerson()), t = useTitleAsk(titleId, true).data, [open, setOpen] = useState(false);
  if (!t?.mayAsk) return null;
  const no = absent(t), some = t.seasons.some((s) => s.here > 0), show = !t.request && no.includes(season) && (!some || no.length > 1) && t.seasons.filter((s) => s.number > 0).length > 1;
  return (
    <>
      {show && <Button icon="plus" onClick={() => setOpen(true)}>{admin ? 'Get' : 'Ask for'} season {season}</Button>}
      {open && <AskFor t={t} chosen={[season]} onClose={() => setOpen(false)} />}
    </>
  );
}
