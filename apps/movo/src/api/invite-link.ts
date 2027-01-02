import { useSyncExternalStore } from 'react';

/* The link of an invite that opened the app. It waits here until the saved sign-in was read, because whoever is signed in at one home has to leave it standing first (phone/door/invited.ts). Only in memory: it holds the invite's secret. */
let link: string | null = null;
const ears = new Set<() => void>(), say = () => ears.forEach((f) => f());

export function keepInvite(next: string) { link = next; say(); }
export function takeInvite() { const was = link; if (was !== null) { link = null; say(); } return was; }
export const useInviteLink = () => useSyncExternalStore((f) => { ears.add(f); return () => ears.delete(f); }, () => link);
