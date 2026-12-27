import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { api, keep, problem } from '../../api/client';
import { usePerson } from '../../api/me';
import type { CatalogueView } from '../../api/types';
import { Button, Code, Field, Group, Load, Note, Page, Row, Tag, useToast } from '../../kit';
import { useCatalogue } from './api';
import { Credit, KeyGuide, region } from './KeyGuide';
import './catalogue.css';

const REGIONS = 'AR AT AU BE BG BR CA CH CL CO CZ DE DK EE ES FI FR GB GR HK HR HU ID IE IL IN IS IT JP KR LT LV MX MY NL NO NZ PE PH PL PT RO RS SE SG SI SK TH TR TW UA US ZA'.split(' ');

export default function MovieDatabase() {
  return <Page title="Movie database"><Load of={useCatalogue()}>{(c) => <Body of={c} />}</Load></Page>;
}

function Body({ of: c }: { of: CatalogueView }) {
  const owner = usePerson().role === 'owner', form = useId(), [open, setOpen] = useState(false), [key, setKey] = useState(''), toast = useToast(), ask = owner && !c.fixed && (open || c.state === 'missing' || c.state === 'refused');
  const save = useMutation({ mutationFn: () => api<CatalogueView>('PUT', '/catalogue/key', { key, region: c.state === 'missing' ? region() : null }), onSuccess: async (v) => { await keep(['settings', 'tmdb'], v); setKey(''); setOpen(false); toast('The new key works'); } });
  const move = useMutation({ mutationFn: (to: string) => api<CatalogueView>('PUT', '/catalogue/region', { region: to }), onSuccess: async (v) => { await keep(['settings', 'tmdb'], v); toast('Saved'); } });
  const names = new Intl.DisplayNames('en', { type: 'region' }), regions = [...new Set([...REGIONS, c.region])].map((r): [string, string] => [r, names.of(r) ?? r]).sort((a, b) => a[1].localeCompare(b[1]));
  return (
    <>
      {c.says && <Note tone={c.state === 'refused' ? 'fail' : 'need'} title={c.state === 'refused' ? "The key doesn't work any more" : "The movie database doesn't answer"}>{c.says}</Note>}
      {c.state === 'missing' && !owner && <Note tone="need" title="movo has no key yet">The owner can add it here.</Note>}
      {c.key && <Group head="Your key" foot={c.fixed ? 'It was given when movo was started, so it can only be changed there.' : !owner ? 'Only the owner can change it.' : undefined}>
        <Row icon="key" title={<Code>{c.key}</Code>} sub="From TMDB, stored locked" trail={<>{c.state === 'fine' ? <Tag tone="ready" icon="check">Works</Tag> : c.state === 'refused' ? <Tag tone="fail" icon="warn">Refused</Tag> : <Tag tone="need" icon="clock">No answer</Tag>}{owner && !c.fixed && !ask && <Button onClick={() => setOpen(true)}>Change</Button>}</>} />
      </Group>}
      {ask && (
        <form id={form} noValidate className="me-key" onSubmit={(e) => { e.preventDefault(); if (key.trim() && !save.isPending) save.mutate(); }}>
          <KeyGuide value={key} onChange={(v) => { setKey(v); save.reset(); }} error={problem(save.error, 'key')} />
          {problem(save.error) && <Note tone="fail" title="The key wasn't saved">{problem(save.error)}</Note>}
          <div className="acts"><Button main submit busy={save.isPending} disabled={!key.trim()}>Check and save</Button>{open && <Button onClick={() => { setOpen(false); setKey(''); save.reset(); }}>Cancel</Button>}</div>
        </form>
      )}
      <section className="group">
        <Field label="Country" value={c.region} onChange={(r) => move.mutate(r)} options={regions} disabled={move.isPending} error={problem(move.error, 'region') ?? problem(move.error)} help="Discover shows the streaming services and the release days of this country." />
      </section>
      <Credit />
    </>
  );
}
