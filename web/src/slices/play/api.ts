import { useMutation, useQuery } from '@tanstack/react-query';
import { api, keep, queries } from '../../api/client';
import { runs, useMe } from '../../api/me';
import type { TitleAsk } from '../../api/types';
import { atButton, here, pressed, toast, wentWrong } from '../../kit';
import { recall, store } from '../catalogue/storage';
import type { CarryOn, PlayBusy, PlaySettings, PlayTitle } from '../../api/types';

const at = encodeURIComponent;
/** Whether what plays, and where somebody is, has changed. The server says "play" too, but only to the others. */
const again = () => queries.invalidateQueries({ queryKey: ['play'] });

export const useCarryOn = () => useQuery({ queryKey: ['play', 'carry-on'], queryFn: () => api<CarryOn[]>('GET', '/play/carry-on'), retry: false });
const titleKey = (id: string) => ['play', 'titles', id];
/** Where this person is in a title that is here. */
export const usePlayTitle = (id: string, here: boolean) => useQuery({ queryKey: titleKey(id), queryFn: () => api<PlayTitle>('GET', `/play/titles/${at(id)}`), enabled: here, retry: false });

/** Off the row at once, and back with Undo. */
export function useOff() {
  const back = (id: string) => api('POST', `/play/carry-on/${at(id)}/undo`).then(again);
  return useMutation({
    mutationFn: (c: CarryOn) => api('DELETE', `/play/carry-on/${at(c.titleId)}`),
    onMutate: async (c) => { const from = pressed(); await keep<CarryOn[]>(['play', 'carry-on'], (all) => all?.filter((x) => x.titleId !== c.titleId)); return from; },
    onSuccess: (_, c) => toast(`${c.name} is off this row`, () => back(c.titleId)),
    onError: atButton.onError,
    onSettled: again,
  });
}

export interface Mark { on: boolean; season?: number; episode?: number }
/** Marks a film, an episode, a season or everything. what is how the message calls it. Undo also brings back what was watched before, and the place. */
export function useMark(id: string) {
  const send = (m: Mark) => api<PlayTitle>('PUT', `/play/titles/${at(id)}/watched`, m);
  const back = async (m: Mark, was: PlayTitle | undefined) => {
    await send({ ...m, on: !m.on });
    const mine = was?.episodes.filter((e) => (m.season === undefined || e.season === m.season) && (m.episode === undefined || e.episode === m.episode)) ?? [];
    if (m.on) for (const e of mine) {
      if (e.watched) await send({ on: true, season: e.season, episode: e.episode });
      if (e.at && e.length) await api('PUT', `/play/titles/${at(id)}/place`, { at: e.at, length: e.length, when: new Date().toISOString(), season: e.season, episode: e.episode });
    }
    if (m.on && was?.at && was.length && !was.episodes.length) await api('PUT', `/play/titles/${at(id)}/place`, { at: was.at, length: was.length, when: new Date().toISOString() });
  };
  return useMutation({
    mutationFn: ({ mark }: { mark: Mark; what: string }) => send(mark),
    onMutate: () => ({ was: queries.getQueryData<PlayTitle>(titleKey(id)), at: pressed() }),
    onSuccess: async (t, { mark, what }, { was }) => {
      await keep(titleKey(id), t);
      void again();
      // One film or one episode: the same button takes it back, so a message is only worth it when a place in it went
      const one = mark.episode !== undefined || !was?.episodes.length, place = mark.episode === undefined ? was?.length && was.at : was?.episodes.find((e) => e.season === mark.season && e.episode === mark.episode && e.length)?.at;
      if (!one || (mark.on && place)) toast(mark.on ? `${what} is marked as watched` : `${what} isn't marked any more`, () => back(mark, was).finally(again));
    },
    onError: (e, _, was) => here(e.message, 'fail', was?.at),
  });
}

/** The next episode isn't here: whether somebody asked for it, and asking for it. The Requests part answers, under the name it uses itself. */
export function useMore(id: string, season: number | undefined) {
  const asked = useQuery({ queryKey: ['requests', 'title', id, false], queryFn: () => api<TitleAsk>('GET', `/requests/title/${at(id)}`), enabled: season !== undefined, retry: false });
  const ask = useMutation({ mutationFn: () => api('POST', '/requests', { titleId: id, seasons: [season], episodes: null, qualityId: null }), onSettled: () => Promise.all([queries.invalidateQueries({ queryKey: ['requests'] }), queries.invalidateQueries({ queryKey: ['titles'] })]) });
  const send = () => void ask.mutateAsync().catch((e: Error) => wentWrong(e, "That didn't work", () => ask.mutateAsync()));
  return { send, request: asked.data?.request, may: !!asked.data?.mayAsk, season: (n: number) => asked.data?.seasons.find((s) => s.number === n), ask };
}

// ---------- For whoever runs movo ----------

export function useBusy() {
  const on = runs(useMe().data?.person);
  return useQuery({ queryKey: ['play', 'busy'], queryFn: () => api<PlayBusy>('GET', '/play/busy'), enabled: on, refetchInterval: 10_000, retry: false });
}
const SLOTS = ['play', 'settings'], SAVE = [...SLOTS, 'save'], saving = () => queries.isMutating({ mutationKey: SAVE });
/** The server says after every step that it changed. While more steps are on their way, what somebody pressed counts, and not a number from in between. */
export const usePlaySettings = () => useQuery({ queryKey: SLOTS, queryFn: async () => { const now = await api<PlaySettings>('GET', '/play/settings'); return saving() ? queries.getQueryData<PlaySettings>(SLOTS) ?? now : now; } });
export const MOST = 8;
/** One more or one less. Somebody presses faster than movo answers: each press counts from the one before, they go one after the other, and only after the last answer anything loads again. */
export function useAtOnce() {
  const save = useMutation({
    mutationKey: SAVE, scope: { id: SAVE.join(' ') },
    mutationFn: (s: PlaySettings) => api('PUT', '/play/settings', s),
    onMutate: (s) => keep(SLOTS, s),
    onSettled: () => (saving() > 1 ? undefined : again()),
  });
  const by = (n: number) => { const now = queries.getQueryData<PlaySettings>(SLOTS); if (now) save.mutate({ atOnce: Math.min(MOST, Math.max(0, now.atOnce + n)) }); };
  return { by, error: save.error };
}

export const watching = (b: PlayBusy) => (!b.watching ? 'Nobody is watching' : b.watching === 1 ? '1 person is watching' : `${b.watching} people are watching`);
export const useBusySub = () => { const b = useBusy().data; return b ? watching(b) : ''; };

// ---------- Places movo couldn't hear about ----------

interface Late { titleId: string; season?: number; episode?: number; at: number; length: number; when: string }
const box = (person: string) => `movo.late.${person}`;
const held = (person: string): Late[] => { try { return JSON.parse(recall(box(person)) ?? '[]') as Late[]; } catch { return []; } };
const same = (a: Late, b: Late) => a.titleId === b.titleId && a.season === b.season && a.episode === b.episode;

/** movo doesn't answer: this device keeps the place, one for each film and episode. */
export const later = (person: string, l: Omit<Late, 'when'>) => { const now = { ...l, when: new Date().toISOString() }; store(box(person), JSON.stringify([...held(person).filter((x) => !same(x, now)), now].slice(-50))); };
export const heard = (person: string, l: Pick<Late, 'titleId' | 'season' | 'episode'>) => { const all = held(person), rest = all.filter((x) => !same(x, l as Late)); if (rest.length !== all.length) store(box(person), JSON.stringify(rest)); };
/** movo only takes them when it knows nothing newer. */
export async function sendLate(person: string) {
  const all = held(person);
  if (!all.length) return;
  for (const { titleId, ...l } of all) {
    // What movo refuses is of no use later either. Only silence keeps it here
    const kept = await api('PUT', `/play/titles/${at(titleId)}/place`, l).then(() => false, (e: { status?: number }) => !e.status);
    if (kept) return;
    heard(person, { titleId, ...l });
  }
  await again();
}
