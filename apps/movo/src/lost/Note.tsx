import { usePathname } from 'expo-router';
import { useMe } from '../api/client';
import { useSession } from '../api/session';
import { useTold } from '../kit/sayat';
import { useGone } from './dropped';
import { useFlow } from './flow';
import { openWays } from './open';

const WAYS = { says: 'Shows what can be done', do: () => openWays('lost', true) };
/** While somebody uses movo and it stops answering: the small message says it over the pages, and there is no page of its own. What is on the screen stays. */
export function Note() {
  const { now: who, moving } = useSession(), inside = !!useMe(false).data?.person && !!who && !moving, path = usePathname(), dated = useFlow((f) => f.dated > 0), waits = useFlow((f) => f.waits), sheet = useFlow((f) => !!f.sheet), { plays } = useTold(), film = path.startsWith('/player');
  useGone({ quiet: !inside || waits || sheet || (film ? !plays : dated || /^\/(sheet|picture|welcome)\b/.test(path)), film, opens: WAYS });
  return null;
}
