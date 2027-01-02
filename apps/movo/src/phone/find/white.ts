/* The letterings of this app, white or not: inks.ts with what movo said, and with the moment when nobody looks. */
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { queries } from '@/api/client';
import { cardOf, titleQuery } from '@/api/titles';
import { choices, heard, inkOf, inksIn } from './inks';

export const inks = choices((id) => inkOf(cardOf(id, (t) => !!inkOf(t))), () => inksIn([['titles'], ['library']].flatMap((queryKey) => queries.getQueriesData({ queryKey }).map(([, data]) => data))));
AppState.addEventListener('change', (now) => { if (now === 'background') void inks.renew(() => AppState.currentState === 'background'); });
/** Which one it is, for whoever is about to fetch it. */
export const inkReady = (id: string) => heard(!!cardOf(id, (t) => t.hasLettering), () => queries.ensureQueryData(titleQuery(id))).then(() => inks.of(id));
/** Draws again when a lettering was changed. */
export const useInks = () => useSyncExternalStore(inks.listen, inks.version);
