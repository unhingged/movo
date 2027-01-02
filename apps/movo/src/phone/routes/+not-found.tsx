import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { useSession } from '@/api/session';

/**
 * An address this app doesn't have, from an old link. Nobody can do anything with an error here, so it goes to the first screen. While nobody is signed in, "/" is closed, so it goes to the door.
 * Back to the one that is open: a <Redirect> would lay a second door on the first, with an arrow back.
 */
export default function Lost() {
  const router = useRouter(), { base, now } = useSession(), to = base && now ? '/' : '/door';
  useFocusEffect(useCallback(() => router.dismissTo(to), [router, to]));
  return null;
}
