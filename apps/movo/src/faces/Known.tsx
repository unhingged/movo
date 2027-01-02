import { useEffect } from 'react';
import { useMe } from '../api/client';
import { knowPeople, knowTheOthers, useSession } from '../api/session';
import { useTaken } from './choosing';
import { canChoose } from './regulars';

/**
 * Keeps the name and the picture of everybody who is signed in on this device as movo says them now, also when they were changed somewhere else: "Who is watching?" is shown before movo can be asked. Draws nothing.
 * It only listens to who is there. Asked from here, movo would have answered while the TV still says hello, and the first page behind the door, there at once then, never hears that it is the one in front: it stays without its tabs.
 */
export function Known() {
  const { now, seats } = useSession(), person = useMe(false).data?.person, me = person?.id === now ? person : undefined, taken = useTaken(me?.id, seats.length > 1 && !!me && canChoose(me)).data?.taken;
  useEffect(() => { if (me) knowPeople([me]); }, [me]);
  useEffect(() => { if (me && taken) knowTheOthers(me.id, taken); }, [me?.id, taken]);
  return null;
}
