import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { short } from '@/api/address';
import { goTo } from '@/api/move';
import { useSession } from '@/api/session';
import { takeTvLink, useTvLink } from '@/api/tv-link';
import { say, toast } from '@/kit';

/** For the layout of the tabs, which is there as soon as somebody is signed in: opens the sheet for a TV whose link came in, also when it came before the sign-in. Once. */
export function useTvAtTheDoor() {
  const link = useTvLink(), { base, homes } = useSession(), router = useRouter(), at = usePathname(), told = useRef<unknown>(null);
  useEffect(() => {
    if (!link || at === '/welcome') return; // Somebody new reads that first
    const mine = takeTvLink(base);
    if (mine) router[at === '/sheet/tv' ? 'replace' : 'push']({ pathname: '/sheet/tv', params: { code: mine.code } });
    else if (link.base && link.base !== base && told.current !== link) {
      told.current = link;
      // Another home of this person: over there the link opens the sheet. The code goes to nobody else
      const theirs = homes.find((h) => h.base === link.base);
      if (theirs) void goTo(theirs.base).then(() => toast(`You're at ${theirs.name ?? short(theirs.base)} now`)); else say({ text: `This TV belongs to the movo at ${short(link.base)}, and you are signed in at ${short(base ?? '')}`, sign: 'warn', tone: 'need' });
    }
  }, [link, base, homes, at, router]);
}
