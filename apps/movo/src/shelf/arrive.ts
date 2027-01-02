/*
 * Somebody pressed Play or More Info on the Home Screen of an Apple TV, and movo opens with movo://player?id=… or movo://title/…
 * The router goes there by itself, except in two cases: a film lies over the pages and would hide them, and "Who is watching?" is asked first, because several people use this TV.
 */
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { session } from '@/api/session';
import { stop } from '@/tv/play/now';

const LONG = 5 * 60_000;
let waits: { path: string; at: number } | null = null;

/** For +native-intent.tsx: every link that opens the app goes through here. */
export function arrive(path: string): string {
  const to = /^[^:]+:\/\/((?:title\/|player\?).+)$/.exec(path)?.[1];
  if (!to) return path;
  if (to.startsWith('title/')) stop();
  const { read, now } = session();
  if (read && now) return path;
  waits = { path: `/${to}`, at: Date.now() };
  return read ? '/' : path;
}

/** For the layout around all pages. inside: somebody is in, and the pages are open. */
export function useArrival(inside: boolean) {
  const begun = useRef(false);
  useEffect(() => {
    const first = !begun.current, to = waits;
    begun.current = true;
    if (!inside || !to) return;
    waits = null;
    // Nobody was asked for, so the router is there already. And who chooses themselves much later has forgotten what they pressed
    if (first || Date.now() - to.at > LONG) return;
    // A moment later: a jump gets lost while the pages of the door are taken away
    const t = setTimeout(() => router.navigate(to.path as '/'), 400);
    return () => clearTimeout(t);
  }, [inside]);
}
