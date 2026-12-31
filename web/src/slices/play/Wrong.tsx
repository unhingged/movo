import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ApiProblem } from '../../api/client';
import { runs, usePerson } from '../../api/me';
import { Button, list } from '../../kit';
import { titleQuery } from '../catalogue/api';
import { I, type Sign } from './icons';
import type { PlayHow } from '../../api/types';
import { time } from './words';

export interface Fault { kind: 'gone' | 'slow' | 'line' | 'busy' | 'other'; says?: string }

/** What an answer of the server means for somebody who wants to watch. */
export function fault(e: unknown): Fault {
  if (!(e instanceof ApiProblem)) return { kind: 'other' };
  if (e.code === 'offline') return { kind: 'line' };
  if (e.code === 'busy') return { kind: 'busy' };
  return e.code === 'file' || e.code === 'missing' ? { kind: 'gone' } : { kind: 'other', says: e.message };
}

interface Said { sign: Sign; head: string; text: string[]; fail?: boolean }

/** One sentence that says what is wrong, one that helps, and the button that does it. */
export function Wrong({ of: { kind, says }, titleId, how, at, onRetry, onLess, onLeave }: { of: Fault; titleId: string; how?: PlayHow; at: number; onRetry: () => void; onLess?: () => void; onLeave: () => void }) {
  const me = usePerson(), box = useRef<HTMLDivElement>(null), title = useQuery({ ...titleQuery(titleId), enabled: kind === 'gone' }).data, boss = list(title?.owners ?? []);
  useEffect(() => { box.current!.querySelector<HTMLElement>('.b')?.focus({ preventScroll: true }); }, [kind]);
  const said: Said = {
    gone: { sign: 'film', fail: true, head: "The file isn't there", text: [`movo knows ${title?.name ?? 'this title'}, but can't open its file any more. Perhaps the disk is off, or somebody moved it.`, runs(me) ? 'Health says more about it.' : `${boss || 'Whoever runs movo'} can see in Health what is wrong.`] } satisfies Said,
    slow: how === 'convert' ? { sign: 'gauge', head: "The server can't keep up", text: ['It converts the film while you watch, and that takes longer than the film runs.', ...(onLess ? ['A smaller picture is less work.'] : [])] } satisfies Said
      : { sign: 'gauge', head: 'The line is too slow for this picture', text: ['The film needs more than what comes through right now.', ...(onLess ? ['A smaller picture needs less.'] : [])] } satisfies Said,
    line: { sign: 'wifioff', head: 'No connection to movo', text: [`${at >= 1 ? `Your place is kept, at ${time(at)}. ` : ''}It goes on by itself as soon as movo answers.`] } satisfies Said,
    busy: { sign: 'clock', head: 'The server is busy', text: ['It already converts as many films at once as it may, and your browser needs this one converted too.', 'Try again in a while. On a screen that can play the file as it is, it starts at once.'] } satisfies Said,
    other: { sign: 'warn', head: "This doesn't play right now", text: [says ?? "Your browser couldn't play what movo sent."] } satisfies Said,
  }[kind];
  return (
    <>
      <div className="wp-dark" />
      <div ref={box} className={`wp-wrong wn-glass thick ${said.fail ? 'fail' : ''}`} role="alertdialog" aria-label={said.head} aria-describedby="wp-why" tabIndex={-1}>
        <I name={said.sign} /><h2>{said.head}</h2><div id="wp-why">{said.text.map((t) => <p key={t}>{t}</p>)}</div>
        <div className="acts">
          {kind === 'slow' ? <>{onLess && <Button main onClick={onLess}>Take the small picture</Button>}<Button main={!onLess} onClick={onRetry}>Keep waiting</Button></>
            : <><Button main onClick={onRetry}>{kind === 'line' ? 'Try now' : 'Try again'}</Button><Button onClick={onLeave}>Back</Button></>}
        </div>
      </div>
    </>
  );
}
