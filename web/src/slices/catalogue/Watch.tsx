import type { ReactNode } from 'react';
import { runs, usePerson } from '../../api/me';
import type { TitleCard } from '../../api/types';
import { Button, Slot } from '../../kit';
import { useAsked, usePlay } from './api';
import { here as isHere } from './pieces';

/** Watching it comes first when it is here, then what else there is. The line under them says why it can't be played. */
export function Watch({ id, here, children }: { id: string; here: boolean; children: ReactNode }) {
  const play = usePlay(id, here).data;
  const why = !play || play.link ? '' : !play.connected ? 'No player is connected yet. The file is safe in the library.'
    : play.answers ? "Jellyfin hasn't found this file yet. It looks through its folders by itself, so this can take a while." : "Jellyfin doesn't answer right now, so this can't be played yet.";
  return (
    <>
      <div className="acts">
        {here && <Button main icon="play" href={play?.link ?? undefined} disabled={!play?.link}>Watch in Jellyfin</Button>}
        {children}
      </div>
      {here && why && <p className="me-why">{why}</p>}
    </>
  );
}

/** What else can be done with it, away from its own page. "Read more" is the main button when there is no other: for a viewer, and for whoever waits for their own request already. */
export function Act({ of: t }: { of: TitleCard }) {
  const me = usePerson(), { data: a, isPending } = useAsked(t.id, false), main = !isHere(t) && !!a && (!a.mayAsk || (!!a.request && a.mine && !runs(me))), to = `/title/${t.id}`;
  if (isPending) return null;
  return <>{main && <Button main to={to}>Read more</Button>}<Slot key={t.id} name="title-action" titleId={t.id} />{!main && <Button round icon="info" label="Read more" to={to} />}</>;
}
