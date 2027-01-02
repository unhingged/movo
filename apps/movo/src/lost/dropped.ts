import { useEffect, useRef } from 'react';
import { useWay } from '../api/reach';
import type { Message } from '../kit/says';
import { says } from '../kit/talk';
import { useNow, type Now } from './about';
import { noteOf, secondsSay } from './words';

/* While somebody uses movo and it stops answering: the one small message says it, on every device, and stays until movo answers. */

const BACK: Message = { text: 'Connected again', sign: 'checkcircle', tone: 'ready' };
/** quiet: it isn't said here, because the page says it itself, or nobody is in. film: one runs, and goes on with what is here already. opens: what a press does, where one can press it. */
export function useGone({ quiet, film = false, opens }: { quiet: boolean; film?: boolean; opens?: Message['opens'] }) {
  const { reach } = useWay(), now = useNow(), on = reach === 'gone' && !quiet && (film || !!now), text = !on ? '' : film ? 'No connection to movo' : noteOf(now!), sub = !on ? '' : film ? 'What is here already plays on' : underOf(now!), press = useRef(opens);
  press.current = opens;
  useEffect(() => {
    if (on) says.stays({ text, sub, sign: 'wifioff', tone: 'need', opens: !film && press.current ? { says: press.current.says, do: () => press.current?.do() } : undefined });
    else if (quiet || reach === 'here') says.stays(null, quiet ? undefined : BACK);
  }, [on, text, sub, film, quiet, reach]);
  useEffect(() => () => says.stays(null), []);
}

const underOf = (x: Now) => (x.trying ? 'Trying now' : x.left === null ? 'Goes on by itself' : secondsSay(x.left));
