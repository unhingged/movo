import { signOut } from '@/api/door';
import { session, standUp } from '@/api/session';
import { forget } from './searches';

/* Somebody leaves this phone or tablet for good. What they looked for goes with them: the next one with this device in their hand needn't know. */
const clean = () => { const { now } = session(); if (now) forget(now); };
/** Signed out here. movo hears of it, when it can be reached. */
export function leaves() { clean(); return signOut(); }
/** Their account is deleted, so movo knows already. */
export function gone() { clean(); return standUp(); }
