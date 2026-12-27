import type { ReactNode } from 'react';
import { Button } from '../../kit';
import { usePlay } from './api';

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
