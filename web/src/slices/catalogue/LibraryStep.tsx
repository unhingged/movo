import { useMutation } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '../../api/client';
import type { ScanView } from '../../api/types';
import { gb, list, Load, many, Note, Slot, StepBody } from '../../kit';
import type { SetupStepProps } from '../../slice';
import { useCatalogue, useFolders, useScan } from './api';
import './catalogue.css';

const counts = (s: ScanView) => list([s.movies && many(s.movies, 'movie'), s.series && many(s.series, 'series', 'series')].filter((x): x is string => !!x)) || 'Nothing yet';

/** movo reads the folders of the step before. The wall next to it is Wall.tsx. */
export default function LibraryStep({ onDone }: SetupStepProps) {
  const noKey = useCatalogue().data?.state === 'missing', scan = useScan(), folders = useFolders().data, fresh = !!folders?.some((f) => !f.readAt && f.state === 'waiting');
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
            {!busy && s.unsure > 0 && (
              <section className="group">
                <h2>{many(s.unsure, 'file')} movo isn't sure about</h2>
                <Slot name="setup-asks" />
                <p className="foot">You can also continue and do this later. movo keeps the questions.</p>
              </section>
            )}
          </StepBody>
        );
      }}
    </Load>
  );
}
