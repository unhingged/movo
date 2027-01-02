import { useNeeds } from '@/api/needs';
import { runs, usePerson } from '@/api/client';
import { useLists } from '@/api/requests';
import type { NewsKind, NoteView, RequestLine } from '@/api/types';
import { ago, list, type IconName, type Tone } from '@/look';
import { answered } from './said';

/* The inbox without its drawing. The TV draws it its own way (tv/inbox.tsx). */

export const KIND: Record<NewsKind, [icon: IconName, tone: Tone]> = {
  asked: ['requests', 'run'], approved: ['check', 'ready'], declined: ['close', 'fail'], ready: ['play', 'ready'], stuck: ['warn', 'need'], check: ['eye', 'need'],
  question: ['chat', 'run'], answer: ['chat', 'run'], problem: ['warn', 'need'], joined: ['person', 'run'], system: ['server', 'off'], signIn: ['shield', 'need'],
};
const DAYS = ['Today', 'Yesterday', 'Earlier'] as const;
const dayOf = (at: string) => { const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000); return days < 1 ? 'Today' : days === 1 ? 'Yesterday' : 'Earlier'; };
export const byDay = (all: NoteView[]) => DAYS.map((day) => ({ day, notes: all.filter((n) => dayOf(n.at) === day) })).filter((d) => d.notes.length > 0);

/** Requests that wait for an answer come first, then everything movo can't solve alone. one: the only one that asks. */
export function useNeedsYou() {
  const on = runs(usePerson()), needs = useNeeds(), lists = useLists().data;
  if (!on || !lists) return { asks: null, needs: [] as ReturnType<typeof useNeeds> };
  const all: RequestLine[] = [...lists.waiting.lines, ...lists.moving.lines.filter((r) => r.more)], one = all.length === 1 ? all[0]! : null, names = [...new Set(all.flatMap((r) => (r.more?.by ?? r.by).slice(0, 1).map((p) => p.name)))];
  return { asks: all.length ? { one, title: one ? `${names[0] ?? 'Somebody'} asks for ${one.titleName}` : `${all.length} requests wait for your answer`, text: one ? 'Waiting for your answer' : `From ${list(names)}` } : null, needs };
}

/** What a message is about by now. One about a yes that somebody gave already doesn't ask again. */
export function useNoteSays(n: NoteView) {
  const said = answered(n, useLists().data);
  return `${ago(n.at)}${said && `. ${said}`}`;
}
