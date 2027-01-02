import { router } from 'expo-router';
import { start } from './play/now';
import { outOfRow } from './stage/among';
import { opens } from './stage/ready';
import { soundGoes } from './stage/sound';
import { undo } from './stage/undo';

/** From anywhere to playing. from 0: from the start. Nothing said: where this person stopped. */
export const watch = (id: string, o: { season?: number | null; episode?: number | null; from?: number } = {}) => { undo.leaves(); start({ titleId: id, season: o.season ?? null, episode: o.episode ?? null, from: o.from ?? null }); };
/** One film or series. From a row of titles it comes as a large card, with the others beside it (large.tsx), and from anywhere else as a page. */
export const openPage = (id: string) => { soundGoes(); if (outOfRow(id)) return; opens(id); router.push(`/title/${encodeURIComponent(id)}`); };
export const open = (t: { id: string }) => openPage(t.id);
/** Somebody's page. Their name and picture are known where one comes from, so they stand there at once. */
export const openPerson = (p: { id: number; name: string; hasPicture?: boolean }) => router.push({ pathname: '/person/[id]', params: { id: String(p.id), name: p.name, ...(p.hasPicture ? { pic: '1' } : {}) } } as never);
/** Everybody who made a title or is in it. */
export const openEverybody = (t: { id: string; name: string }) => router.push({ pathname: '/cast/[id]', params: { id: t.id, name: t.name } } as never);
/** A row of Home as a page. Its name is known, so it stands there at once. */
export const openRow = (r: { key: string; name: string }) => router.push({ pathname: '/row/[key]', params: { key: r.key, name: r.name } } as never);
export const openGenre = (id: string) => router.push(`/genre/${encodeURIComponent(id)}` as never);
/** What movo isn't sure about. from: only the files that are in the library already. id: the one to begin with. */
export const openChecks = (from?: 'library', id?: string) => router.push({ pathname: '/checks', params: { ...(from ? { from } : {}), ...(id ? { id } : {}) } } as never);
