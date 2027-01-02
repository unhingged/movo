import { useEffect, useRef, useState } from 'react';
import { useLists } from '@/api/requests';
import { say, short } from '@/kit';
import { useTold } from '@/kit/sayat';
import { list } from '@/look/text';
import { useGone } from '@/lost/dropped';
import { useFlow } from '@/lost/flow';
import { usePlaying } from './play/now';

/** What comes up by itself on whatever page somebody is, always as the one small message (kit/Pill.tv.tsx): that movo doesn't answer, and "Dune is here". That one stays away from a film that runs, and waits until it is over. */
export function Arrivals() {
  const lists = useLists().data, before = useRef<Map<string, string> | null>(null), film = !!usePlaying(), { plays } = useTold(), [next, setNext] = useState<string[]>([]), dated = useFlow((f) => f.dated > 0);
  // A page that came without movo says so itself, and so does a film that can't go on
  useGone({ quiet: film ? !plays : dated, film });
  useEffect(() => {
    if (!lists) return;
    const all = [...lists.waiting.lines, ...lists.moving.lines, ...lists.ready.lines], was = before.current;
    before.current = new Map(all.map((r) => [r.id, r.state]));
    const come = was ? all.filter((r) => r.state === 'ready' && was.has(r.id) && was.get(r.id) !== 'ready') : [];
    if (come.length) setNext((n) => [...n, ...come.map((r) => r.titleName)]);
  }, [lists]);
  useEffect(() => { if (film || !next.length) return; say({ text: `${list(next.map((x) => short(x)))} ${next.length === 1 ? 'is' : 'are'} here`, sign: 'checkcircle', tone: 'ready', later: true }); setNext([]); }, [next, film]);
  return null;
}
