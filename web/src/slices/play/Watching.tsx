import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useToast } from '../../kit';
import { Player } from './Player';
import { watch } from './words';
import './play.css';
import './play-web.css';

/** /watch/<title>?season=1&episode=4. Without them movo goes on where somebody stopped. */
export default function Watching() {
  const id = useParams().id!, [q] = useSearchParams(), at = useLocation(), go = useNavigate(), toast = useToast(), n = (k: string) => { const t = q.get(k), v = Number(t); return t && Number.isFinite(v) && v >= 0 ? v : undefined; };
  const season = n('season'), episode = n('episode'), one = season !== undefined && episode !== undefined, inside = useRef(at.key !== 'default').current;
  // "From the start" is said once. Somebody who loads the page again goes on where they are
  useEffect(() => { if (q.has('from')) void go(watch(id, one ? { season, episode } : null), { replace: true }); }, []);
  return (
    <main data-scroll>
      <Player
        of={{ titleId: id, ...(one ? { season, episode } : {}), from: n('from') }}
        onLeave={(done) => { if (inside) void go(-1); else void go(`/title/${encodeURIComponent(id)}`, { replace: true }); if (done) toast('Watched'); }}
        // The next one takes the place of this one, so Back still leads out of the player
        onNext={(e) => void go(watch(id, e), { replace: true })}
      />
    </main>
  );
}
