import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, problem } from '../../api/client';
import type { ScanView, UnsureView } from '../../api/types';
import { Button, gb, list, Load, many, Note, Poster, StepBody, useToast } from '../../kit';
import type { SetupStepProps } from '../../slice';
import { useCatalogue, useFolders, useScan, useUnsure } from './api';
import { MatchSheet } from './MatchSheet';
import './catalogue.css';

const counts = (s: ScanView) => list([s.movies && many(s.movies, 'movie'), s.series && many(s.series, 'series', 'series')].filter((x): x is string => !!x)) || 'Nothing yet';

/** movo reads the folders of the step before. The wall next to it is Wall.tsx. */
export default function LibraryStep({ onDone }: SetupStepProps) {
  const noKey = useCatalogue().data?.state === 'missing', scan = useScan(), folders = useFolders().data, unsure = useUnsure().data ?? [], fresh = !!folders?.some((f) => !f.readAt && f.state === 'waiting');
  const look = useMutation({ mutationFn: () => api('POST', '/library/scan') });
  useEffect(() => { if (fresh) look.mutate(); }, [fresh]);
  return (
    <Load of={scan}>
      {(s) => {
        const busy = s.running || fresh || (s.waiting > 0 && !s.problem), any = s.movies + s.series > 0;
        return (
          <StepBody title={busy ? 'Reading your folders' : any ? counts(s) : s.waiting || s.unsure ? 'movo found your files' : 'These folders are empty'} text={busy ? `${counts(s)} so far. You can continue while this runs.` : any ? `${gb(s.size)} in all. Nothing in your folders was changed.` : s.waiting ? `It gives them their titles as soon as ${noKey ? 'it has a key for the movie database' : 'the movie database answers'}.` : s.unsure ? "It isn't sure which titles they are. Nothing in your folders was changed." : "That's fine. What movo downloads will go here."} main={{ label: 'Continue', onClick: onDone }}>
            {busy && <p className="su-now mono" aria-hidden="true">{s.reading}</p>}
            {s.problem && s.waiting > 0 && <Note tone="need" title={`${many(s.waiting, 'file')} still ${s.waiting === 1 ? 'has' : 'have'} no title`}>{noKey ? 'You left the key for later. Add it in the step before the folders, or afterwards in Settings.' : s.problem}</Note>}
            {!busy && unsure.length > 0 && (
              <section className="group">
                <h2>{many(unsure.length, 'file')} movo isn't sure about</h2>
                {unsure.slice(0, 8).map((u) => <Match key={u.id} of={u} />)}
                <p className="foot">{unsure.length > 8 ? `${unsure.length - 8} more are in the library. ` : ''}Pick the right one, or continue and do it later in the library.</p>
              </section>
            )}
          </StepBody>
        );
      }}
    </Load>
  );
}

function Match({ of: u }: { of: UnsureView }) {
  const toast = useToast(), path = `/library/unsure/${u.id}` as const, [open, setOpen] = useState(false);
  const pick = useMutation({ mutationFn: (titleId: string) => api('PUT', path, { titleId }), onSuccess: (_, id) => toast(`Matched to ${u.guesses.find((g) => g.id === id)?.name}`, () => void api('DELETE', path)) });
  return (
    <div className="su-match" data-k={`u-${u.id}`}>
      <p className="mono">{u.file}</p>
      <div>
        {u.guesses.slice(0, 3).map((g) => <button key={g.id} type="button" disabled={pick.isPending} onClick={() => pick.mutate(g.id)}><Poster id={g.id} title={g.name} size="s" quiet none={!g.hasPoster} /><span><b>{g.name}</b><small>{g.year}</small></span></button>)}
        {!u.guesses.length && <Button plain onClick={() => setOpen(true)}>Search for the title</Button>}
      </div>
      {problem(pick.error) && <p className="me-text">{problem(pick.error)}</p>}
      {open && <MatchSheet of={u} onClose={() => setOpen(false)} />}
    </div>
  );
}
