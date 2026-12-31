import { Button } from '../../kit';
import type { PlayStart } from '../../api/types';
import type { useMore } from './api';

/** The credits run, and the next episode begins by itself. */
export const NextOne = ({ of, titleId, left, stay, onGo, onStay }: { of: NonNullable<PlayStart['next']>; titleId: string; left: number; stay: boolean; onGo: () => void; onStay: () => void }) => (
  <div className="wp-next wn-glass thick" role="group" aria-label="The next episode" data-still={stay || undefined}>
    <span className="wp-shot"><img src={`/api/art/${encodeURIComponent(titleId)}/${of.hasStill ? `${of.season}/${of.episode}` : 'backdrop'}`} alt="" /></span>
    <div><small className="wp-count">{stay ? 'Next episode' : `Next episode in ${Math.max(1, left)} second${left > 1 ? 's' : ''}`}</small><b>{of.name ?? `Episode ${of.episode}`}</b><div className="acts"><Button main icon="play" onClick={onGo}>Watch now</Button>{!stay && <Button label="Wait. Don't start the next episode by itself" onClick={onStay}>Wait</Button>}</div></div>
  </div>
);

/** The next one isn't here. It can be asked for without leaving the player. */
export function Missing({ of, more, onStay }: { of: NonNullable<PlayStart['waits']>; more: ReturnType<typeof useMore>; onStay: () => void }) {
  const asked = more.request && !['ready', 'declined'].includes(more.request.state) ? more.request : null, done = more.ask.isSuccess;
  return (
    <div className="wp-next wn-glass thick" role="group" aria-label="The next episode">
      <div><small>{`Season ${of.season}, episode ${of.number}`}</small><b>{asked || done ? (asked && asked.state !== 'asked' ? 'It is on its way' : 'You asked for it') : "The next one isn't here yet"}</b>{more.ask.error && <small role="alert">{more.ask.error.message}</small>}
        <div className="acts">{more.may && !asked && !done ? <><Button main icon="plus" busy={more.ask.isPending} onClick={() => more.ask.mutate()}>{`Ask for season ${of.season}`}</Button><Button onClick={onStay}>Not now</Button></> : <Button main onClick={onStay}>All right</Button>}</div></div>
    </div>
  );
}
