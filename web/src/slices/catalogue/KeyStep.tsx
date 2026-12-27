import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { api, keep, problem } from '../../api/client';
import type { CatalogueView } from '../../api/types';
import { Load, Note, StepBody } from '../../kit';
import type { SetupStepProps } from '../../slice';
import { useCatalogue } from './api';
import { Credit, KeyGuide, region } from './KeyGuide';
import './catalogue.css';

export default function KeyStep({ onDone, onSkip }: SetupStepProps) {
  const now = useCatalogue(), form = useId(), [key, setKey] = useState('');
  const save = useMutation({ mutationFn: () => api<CatalogueView>('PUT', '/catalogue/key', { key, region: region() }), onSuccess: async (v) => { await keep(['settings', 'tmdb'], v); onDone(); } });
  return (
    <Load of={now}>
      {(c) => {
        const has = c.state === 'fine' || c.state === 'away';
        return (
          <StepBody title="Where should movo look things up?" text="movo needs to know which movies and series exist, and what their posters look like. The movie database TMDB tells it, with a free key of your own." skip="Without it, movo can't show or find movies and series." onSkip={has ? undefined : onSkip} main={has && !key ? { label: 'Continue', onClick: onDone } : { label: save.isPending ? 'Checking the key' : 'Check and continue', submit: form, busy: save.isPending, disabled: !key.trim() }}>
            {has && <Note tone="ready" title="The key works">{c.fixed ? 'It was given when movo was started.' : `You use ${c.key}. To change it, copy another one here.`}</Note>}
            {problem(save.error) && <Note tone="fail" title="The key wasn't saved">{problem(save.error)}</Note>}
            {!c.fixed && <form id={form} noValidate onSubmit={(e) => { e.preventDefault(); if (key.trim() && !save.isPending) save.mutate(); }}><KeyGuide value={key} onChange={(v) => { setKey(v); save.reset(); }} error={problem(save.error, 'key')} /></form>}
            <Credit />
          </StepBody>
        );
      }}
    </Load>
  );
}
