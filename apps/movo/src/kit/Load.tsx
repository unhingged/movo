import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiProblem, problem, useReach } from '../api/client';
import { DEVICE } from '../api/device';
import { TIMES } from '../api/lost';
import { Bones, Shaped, type Shape } from './Bones';
import Animated from 'react-native-reanimated';
import { Button } from './Button';
import { Empty, Waiting } from './Empty';
import { Gone, Stale } from './Gone';
import { Holds, useHolds } from './fills';
import { coming } from './soft';

/** What useQuery gives back. */
export interface Loaded<X> { data: X | undefined; error: unknown; refetch: () => unknown; dataUpdatedAt?: number }

/** A question that got no answer, for as long as it takes to know whether movo is gone, and once more when it is back. */
export function useSoon(on: boolean) {
  const [over, setOver] = useState(false);
  useEffect(() => { setOver(false); if (!on) return; const t = setTimeout(() => setOver(true), TIMES.WHY + 1500); return () => clearTimeout(t); }, [on]);
  return on && !over;
}

/** Shows what came, waits quietly for it, or says what went wrong and offers to try again. An older answer stays when movo can't be reached. like: what will stand there, when it isn't rows. dated: says so over an older answer. own: what comes has a movement of its own. Everything else fades in when it was waited for, and simply stands there when it was known. */
export function Load<X>({ of: q, like, columns, dated, own, children }: { of: Loaded<X>; like?: Shape; columns?: number; dated?: boolean; own?: boolean; children: (data: X) => ReactNode }) {
  const reach = useReach(), page = useContext(Shaped), shape = like ?? page, [tried, setTried] = useState<'busy' | 'again' | null>(null), late = useRef(false), [full, tell] = useHolds(), soon = useSoon(reach !== 'gone' && q.error instanceof ApiProblem && q.error.code === 'offline');
  if (q.data === undefined) late.current = true;
  if (q.data !== undefined) {
    const all = <Holds value={tell}>{dated && !DEVICE.tv && <Stale at={q.dataUpdatedAt} onAgain={q.refetch} />}{children(q.data)}</Holds>;
    return late.current && !own && !DEVICE.tv ? <Animated.View entering={coming()} style={full ? { flexGrow: 1 } : undefined}>{all}</Animated.View> : all;
  }
  // The page would only wait for what can't come. It asks again by itself when movo is back
  if (reach === 'gone') return <Gone onAgain={() => void q.refetch()} />;
  // Most breaks are over before anybody has to hear about them, and the moment movo is back the last error still says that it wasn't there
  if (!q.error || soon) return shape && !DEVICE.tv ? <Bones like={shape} columns={columns} /> : <Waiting />;
  // The server broke, and has nothing to say about it that would help. Or something in front of it did, for this question only: movo itself answers, otherwise it would be gone
  if (!DEVICE.tv && (!(q.error instanceof ApiProblem) || q.error.code === 'unknown' || q.error.code === 'broke' || q.error.code === 'offline')) return (
    <Empty icon="warn" title="This didn't load" action={<Button main big busy={tried === 'busy'} onPress={() => { setTried('busy'); void Promise.resolve(q.refetch()).finally(() => setTried('again')); }}>{tried === 'busy' ? 'Trying' : 'Try again'}</Button>}>
      {tried ? "movo answered, but not with this page. It still doesn't. Try again in a minute." : 'movo answered, but not with this page. Nothing you did is lost.'}
    </Empty>
  );
  return <Empty icon="warn" title="This didn't load" action={<Button {...(DEVICE.tv ? { icon: 'refresh' } : { main: true, big: true })} first onPress={() => void q.refetch()}>Try again</Button>}>{problem(q.error) ?? (q.error instanceof Error ? q.error.message : null)}</Empty>;
}
