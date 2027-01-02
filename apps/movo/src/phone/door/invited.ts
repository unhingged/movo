import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { read } from '@/api/address';
import { takeInvite, useInviteLink } from '@/api/invite-link';
import { goTo } from '@/api/move';
import { session, useSession } from '@/api/session';
import { failed, toast } from '@/kit';

/** For the layout around everything: opens an invite whose link started the app, also for somebody who is signed in at another home. That home stays as it is until the new account is there. */
export function useInvited() {
  const link = useInviteLink(), { read: ready, moving } = useSession(), router = useRouter();
  useEffect(() => {
    if (link === null || !ready || moving) return;
    takeInvite();
    const open = () => router.push({ pathname: '/door/hello', params: { link } });
    if (!session().now) { open(); return; }
    let base: string;
    try { const place = read(link); if (!place.invite) throw new Error(); base = place.base; } catch { failed('This link is not whole. Copy it again from the message you got, up to its last character'); return; }
    if (base === session().base) { toast('You are in this home already'); return; }
    void goTo(base).then(() => (session().now ? toast('You are in this home already') : open()));
  }, [link, ready, moving, router]);
}
