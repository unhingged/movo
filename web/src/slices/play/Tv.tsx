import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { api, ApiProblem, problem, queries } from '../../api/client';
import { usePerson } from '../../api/me';
import { Button, Icon, Page } from '../../kit';
import type { PairAsk } from '../../api/types';
import { KIND } from './words';
import './play.css';

/** What a code looks like, however it is typed. */
const tidy = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6), split = (s: string) => (s.length > 3 ? `${s.slice(0, 3)} ${s.slice(3)}` : s);

/** /tv, or /tv?code=4K7M2P from the square code on the TV. */
export default function Tv() {
  const me = usePerson(), go = useNavigate(), [q, setQ] = useSearchParams(), [code, setCode] = useState(() => tidy(q.get('code') ?? '')), full = code.length === 6;
  const ask = useQuery({ queryKey: ['pair', code], queryFn: () => api<PairAsk>('GET', `/pair/code/${code}`), enabled: full, retry: false, staleTime: 0, gcTime: 0 });
  const yes = useMutation({ mutationFn: () => api('POST', `/pair/code/${code}`), onSuccess: () => queries.invalidateQueries({ queryKey: ['people'] }) });
  const again = () => { yes.reset(); setCode(''); if (q.has('code')) setQ({}, { replace: true }); };
  const wrong = full && ask.error ? (ask.error instanceof ApiProblem ? ask.error.message : problem(ask.error)) : '';
  const tv = full ? ask.data : undefined;
  return (
    <Page title="Let a TV in" back>
      <div className="wa-tv">
        {tv && yes.isSuccess ? (
          <section className="wa-ask ready" role="status"><Icon name="checkcircle" /><h2>{`${tv.name} is signed in`}</h2><p>The TV goes on by itself. You can sign it out again in your account.</p><div className="acts"><Button main onClick={() => void go('/')}>Done</Button><Button onClick={again}>Let another one in</Button></div></section>
        ) : tv ? (
          <section className="wa-ask" role="status">
            <Icon name="tv" /><h2>{`Let ${tv.name} in?`}</h2><p>{`This ${KIND[tv.kind]} wants to use movo as ${me.name}. It sees what you see: what you were watching, and what you asked for.`}</p><p>Only say yes when the TV is in front of you.</p>
            {yes.error && <p role="alert">{yes.error instanceof ApiProblem ? yes.error.message : problem(yes.error)}</p>}
            <div className="acts"><Button main busy={yes.isPending} onClick={() => yes.mutate()}>Let it in</Button><Button onClick={again}>No</Button></div>
          </section>
        ) : (
          <>
            <ol className="wa-steps"><li><b>1</b><span>Open movo on the TV and choose Sign in with your phone.</span></li><li><b>2</b><span>Type the code that the TV shows.</span></li></ol>
            <label htmlFor="wa-code">Code on the TV</label>
            <input className="wa-code" id="wa-code" value={split(code)} placeholder="4K7 M2P" maxLength={9} autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} aria-invalid={!!wrong || undefined} aria-describedby="wa-said" onChange={(e) => setCode(tidy(e.target.value))} />
            {wrong ? <p className="err" id="wa-said" role="alert"><Icon name="warn" /><span>{wrong}</span></p> : <p className="help" id="wa-said">{full ? 'Looking for the TV' : "Six letters and numbers. It doesn't matter how you type them."}</p>}
          </>
        )}
      </div>
    </Page>
  );
}
