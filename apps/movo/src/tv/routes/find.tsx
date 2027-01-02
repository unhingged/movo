import { useState } from 'react';
import { useSession } from '@/api/session';
import { In } from '@/tv/door/In';
import { Who } from '@/tv/door/Who';

/**
 * The first screen of a new TV. When somebody's sign-in ends while the TV is on, the app lands here as well, although others are still signed in: then the screen for them stands here at once,
 * because jumping there from here gets lost while the other screens are taken away.
 */
export default function Find() {
  const { base, seats } = useSession(), [known] = useState(!!base && seats.length > 0);
  return known && seats.length ? <Who /> : <In />;
}
