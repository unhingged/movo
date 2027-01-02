import { Stack } from 'expo-router';
import type { ReactNode } from 'react';
import { Front } from '@/api/front';
import { Inside } from '@/shell';
import { useHomeName } from '@/lost/name';
import { Arrivals } from '@/tv/Notes';
import { usePlaying } from '@/tv/play/now';
import { Over } from '@/tv/play/Over';
import { Frame } from '@/tv/stage/Frame';
import { Around, Layers } from '@/tv/large';
import { PAGE, PLACE } from '@/tv/stage/move';
import { C } from '@/tv/stage/pt';

/** What the menu leads to */
const PLACES = new Set(['search', 'library', 'requests', 'downloads', 'inbox', 'account']);
export const unstable_settings = { anchor: 'index' };
/** Everything for somebody who is signed in. The menu lies over all pages, and a film over everything. */
export default function Layout() {
  return <Inside><Named /><Over><Beside><Frame><Stack screenLayout={({ children }) => <Around>{children}</Around>} screenOptions={({ route }) => ({ headerShown: false, animation: 'fade', animationDuration: PLACES.has(route.name) ? PLACE : PAGE, contentStyle: { backgroundColor: C.ground } })} /><Layers /></Frame></Beside></Over><Arrivals /></Inside>;
}
/** The menu stands around the pages, and nobody sees it while a film plays. */
function Beside({ children }: { children: ReactNode }) { return <Front rank={2} on={!usePlaying()}>{children}</Front>; }
/** Keeps what this home is called, for the words while movo doesn't answer. */
const Named = () => { useHomeName(); return null; };
