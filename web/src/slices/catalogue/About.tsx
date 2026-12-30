import { runs, usePerson } from '../../api/me';
import type { TitleView } from '../../api/types';
import { Group, list, Note, Row, Sheet } from '../../kit';
import { useScores } from './api';
import { ageIn, country } from './words';

/** What somebody wants to know once in a while. */
export function About({ of: t, onClose }: { of: TitleView; onClose: () => void }) {
  const admin = runs(usePerson()), omdb = useScores().data?.omdb, set = t.collection, on = t.streaming;
  const rows = ([
    ['Original title', t.originalName !== t.name && t.originalName], ['Language', t.language], ['Age', t.age && ageIn(t.age)], ['Country', list(t.countries)], ['Made by', list(t.studios)], ['First shown on', list(t.networks)],
    ['How it stands', t.kind === 'series' && (t.running ? 'More is coming' : t.status === 'ended' || t.status === 'canceled' ? 'It has ended' : '')], ['Collection', set && `${set.name}${set.part && set.of ? `, part ${set.part} of ${set.of}` : ''}`], ['Awards', t.awards],
  ] as const).filter(([, v]) => v);
  return (
    <Sheet title={`More about ${t.name}`} cancel="Close" onClose={onClose}>
      {rows.length > 0 ? <dl className="rows ti-rare">{rows.map(([k, v]) => <div key={k} className="row" data-k={`ra-${k}`}><dt>{k}</dt><dd>{v}</dd></div>)}</dl> : <Note title="Nothing more is known yet">The movie database fills up when the day comes closer.</Note>}
      {on && on.services.length > 0 && <Group head="Also streaming on" foot={`This comes from ${on.credit}.`}><Row icon="tv" title={list(on.services.map((s) => s.name))} sub={`With a subscription or for free, in ${country(on.country)}`} /></Group>}
      {admin && omdb?.state === 'missing' && <Group head="Scores" foot="Only people who run movo see this."><Row icon="star" title="Add Rotten Tomatoes and Metacritic" sub="With a free key from OMDb. It takes a few minutes" to="/settings/scores" /></Group>}
    </Sheet>
  );
}
