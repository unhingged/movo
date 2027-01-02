import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ApiProblem, problem, queries } from '@/api/client';
import { join } from '@/api/door';
import { session } from '@/api/session';
import type { JoinForm } from '@/api/types';
import { regular } from '@/faces/regulars';
import { toast } from '@/kit';
import { haptic } from '@/look';
import { joining } from './joining';

/** The door closes behind somebody who is let in, and only then there is a way to the first screen inside. Whoever got a picture sees it first. Without a free one, and with an older movo, there is nothing to show. */
const greet = (to: '/picture' | '/welcome', tries = 0) => setTimeout(() => { if (session().now) router.push(to); else if (tries < 20) greet(to, tries + 1); }, 350);

/** Makes the account. When movo says no to the name, the page before says why, and when the invite is gone meanwhile, the first one does. */
export const useJoin = (jellyfin: boolean, onWrong?: () => void) => useMutation({
  mutationFn: (form: Pick<JoinForm, 'name' | 'password' | 'email'>) => join({ secret: joining.secret, jellyfin, ...form }),
  onSuccess: ({ person, new: fresh }) => { haptic.done(); joining.secret = ''; if (fresh) greet(regular(person.picture) ? '/picture' : '/welcome'); else toast(`${person.name}, you already had an account here. The invite is still good`); },
  onError: (e) => {
    haptic.wrong(); onWrong?.();
    if (e instanceof ApiProblem && e.code === 'invite') { void queries.invalidateQueries({ queryKey: ['invite'] }); router.dismiss(jellyfin ? 1 : 2); return; }
    const trouble = { name: problem(e, 'name'), email: problem(e, 'email') };
    if (!jellyfin && (trouble.name || trouble.email)) { joining.trouble = trouble; router.back(); }
  },
});
