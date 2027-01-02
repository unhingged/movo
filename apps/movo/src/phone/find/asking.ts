import { useState } from 'react';
import { api, problem, runs, usePerson } from '@/api/client';
import { again, useAskFor, useRoom, useTitleAsk, useUndoable } from '@/api/requests';
import type { AskAnswer } from '@/api/types';
import { tries } from '@/kit';
import { list, many, say as saying, type Said } from '@/look';
import { asksLeft, freesUp, on } from '@/phone/requests/words';

export interface AskSeason { number: number; episodes: number; /** Already here, or asked for: nothing to choose */ here: boolean; off: boolean; tick: boolean }
const last = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

/** Asking for a movie or for seasons, without how it looks: after web/src/slices/requests/AskFor.tsx. t is missing as long as movo hasn't answered. done: it was sent. */
export function useAsking(id: string, chosen: number[] | undefined, done: () => void) {
  const admin = runs(usePerson()), q = useTitleAsk(id, true), quick = useTitleAsk(id).data, t = q.data ?? quick, r = t?.request, join = !!r && !t!.mine, series = t?.kind === 'series', all = t?.seasons.filter((s) => s.number > 0) ?? [], has = (n: number) => !!r && (r.seasons.includes(n) || r.episodes.some((e) => e.season === n));
  const can = all.filter((s) => !s.here && !has(s.number) && !s.asked).map((s) => s.number), room = useRoom().data?.filter((f) => f.kind === t?.kind) ?? [];
  // Until somebody chooses, all of it is meant, or what the page they came from said
  const [picks, setPicks] = useState<number[]>(), want = picks ?? chosen?.filter((n) => can.includes(n)) ?? can, [quality, setQuality] = useState<string>(), [folder, setFolder] = useState(''), ask = useAskFor(), say = useUndoable(), picked = quality ?? t?.choices?.default ?? '';
  const some = can.filter((n) => want.includes(n)), full = some.length === can.length, none = !!t && !r && t.left.count === 0 && !admin, mine = !!r && t!.mine, every = !!t && series && !can.length && !join, stop = none || mine || every;
  const send = () => t && ask.mutate({ ask: { titleId: t.titleId, seasons: series ? [...new Set([...(join ? r!.seasons : []), ...some])] : null, episodes: series && join ? r!.episodes : null, qualityId: admin && !r && picked !== t.choices?.default ? picked : null },
    done: (a: AskAnswer) => {
      done();
      // Asking has no place for the folder, so it is a change to what was just asked for
      if (admin && folder && a.requestId) tries(() => api('PATCH', `/requests/${encodeURIComponent(a.requestId!)}`, { folderId: folder }).then(again), "movo couldn't change the folder");
      say(join ? `You joined the request for ${t.titleName}` : a.outcome === 'started' ? `movo ${t.comes ? 'waits' : 'is looking'} for ${t.titleName}` : a.outcome === 'already' ? 'This was asked for already' : `${t.boss} hears about ${t.titleName}`, a.requestId);
    } });
  const text = !t ? '' : join ? `${list(r!.by.map((p) => p.name)) || 'Somebody'} already asked for ${series ? 'some of this' : 'this'}. Join, and you both hear when it's ready.${t.left.limit ? " Joining doesn't use up a request." : ''}`
    : t.comes ? `It comes out ${on(t.comes)}. ${t.needsYes ? `${t.boss} decides, and movo gets it then.` : 'movo gets it then and tells you.'}`
      : t.needsYes ? `${t.boss} gets a message and decides. You hear back either way.` : "No approval needed. movo starts looking right away and tells you when it's ready.";
  const left = t && !join && !admin && t.left.count != null ? ` ${series ? 'This counts as one request, however many seasons. ' : ''}${asksLeft(t.left)}` : '';
  /** Why nothing can be asked for */
  const note: { tone: Said['tone']; title: string; text: string } | null = !t ? null : mine ? { tone: saying(r!).tone, title: 'You already asked for this', text: `${saying(r!).text}. You hear when it's ready.` }
    : every ? { tone: 'ready', title: 'Every season is here', text: 'There is nothing left to ask for.' }
      : none ? { tone: 'need', title: `No requests left this ${t.left.limit?.per}`, text: `You can ask for ${many(t.left.limit?.count ?? 0, 'title')} a ${t.left.limit?.per}.${freesUp(t.left)} You can still join a request somebody else made.` } : null;
  const first = admin && !join && !stop, qualities = first && t?.choices && t.choices.all.length > 1 ? t.choices.all : null;
  return {
    t, q, admin, title: admin ? 'Get it' : 'Ask for it', ok: stop || !t ? null : join ? 'Join' : admin ? 'Get it' : 'Ask', off: !!series && !join && !some.length, busy: ask.isPending, send,
    says: text + left, note, wrong: ['seasons', 'qualityId', undefined].map((f) => problem(ask.error, f)).find(Boolean) ?? null,
    seasons: series && !stop ? all.map((s): AskSeason => { const here = s.here > 0, off = here || has(s.number) || s.asked; return { number: s.number, episodes: s.episodes, here, off, tick: off || want.includes(s.number) }; }) : [],
    flip: (n: number) => setPicks(want.includes(n) ? want.filter((x) => x !== n) : [...want, n]), /** Null: there is only one to choose */ flipAll: can.length > 1 ? () => setPicks(full ? [] : can) : null, full,
    quality: qualities && { value: picked, all: qualities, choose: setQuality }, folder: first && room.length > 1 ? { value: folder, all: [{ id: '', name: 'movo chooses', path: '' }, ...room.map((f) => ({ id: f.id, name: last(f.path), path: f.path }))], choose: setFolder } : null,
  };
}
