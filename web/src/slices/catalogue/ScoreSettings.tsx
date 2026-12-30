import { useMutation } from '@tanstack/react-query';
import { api, keep, problem } from '../../api/client';
import type { ImdbView, OmdbView, ScoresState, ScoresView } from '../../api/types';
import { Button, gb, Group, Load, many, Note, Page, Row, Toggle, useToast } from '../../kit';
import { useScores } from './api';
import { OmdbGuide } from './OmdbGuide';
import './catalogue.css';

export default function ScoreSettings() {
  return <Page title="Scores"><Load of={useScores()}>{(s) => <Body of={s} />}</Load></Page>;
}

const save = (v: ScoresView) => keep(['settings', 'scores'], v);

function Body({ of: { imdb, omdb } }: { of: ScoresView }) {
  const toast = useToast(), turn = useMutation({ mutationFn: (to: { imdb?: boolean; omdb?: boolean }) => api<ScoresView>('PUT', '/catalogue/scores', to), onSuccess: save });
  const drop = useMutation({ mutationFn: () => api<ScoresView>('DELETE', '/catalogue/scores/key'), onSuccess: async (v) => { await save(v); toast('The key is removed'); } });
  const wrong = problem(turn.error) ?? problem(drop.error), again = omdb.state === 'refused' && !omdb.fixed;
  return (
    <>
      <p className="me-text">What others think of a film or a series, on its page.</p>
      {wrong && <Note tone="fail" title="That didn't work">{wrong}</Note>}
      {imdb.state === 'away' && <Note tone="need" title="IMDb doesn't answer">{imdb.says}</Note>}
      <Group foot="movo gets the whole list from IMDb once a day, so IMDb never hears which titles you look at. Without it, the number from TMDB stands there.">
        <Switch name="IMDb" says={list(imdb)} on={imdb.on} busy={turn.isPending} onChange={(on) => turn.mutate({ imdb: on })} />
      </Group>
      {omdb.says && omdb.state !== 'untested' && <Note tone={omdb.state === 'refused' ? 'fail' : 'need'} title={SAYS[omdb.state]!}>{omdb.says}</Note>}
      {omdb.key && !again && (
        <Group head="Rotten Tomatoes and Metacritic" foot={`${omdb.fixed ? 'The key was given when movo was started, so it can only be changed there. ' : ''}OMDb hears which title it is when somebody opens a page. movo keeps the answer for a week.`}>
          <Switch name="Both of them" says={SAYS[omdb.state] ?? ''} on={omdb.on} busy={turn.isPending} onChange={(on) => turn.mutate({ omdb: on })} />
          <Row icon="key" title="Your key" sub="From OMDb, stored locked" trail={!omdb.fixed && <Button busy={drop.isPending} onClick={() => drop.mutate()}>Remove the key</Button>} />
          <Row icon="gauge" title="Today" sub={today(omdb)} />
        </Group>
      )}
      {(!omdb.key || again) && <OmdbGuide />}
    </>
  );
}

const Switch = ({ name, says, on, busy, onChange }: { name: string; says: string; on: boolean; busy: boolean; onChange: (on: boolean) => void }) => <div className="row"><span className="body"><b>{name}</b><small>{says}</small></span><Toggle label={name} on={on} disabled={busy} onChange={onChange} /></div>;

const SAYS: Partial<Record<ScoresState, string>> = { fine: 'The key works', off: 'Off', untested: 'movo tries the key when somebody opens a page', refused: "The key doesn't work any more", usedUp: 'No more questions today', away: "OMDb doesn't answer" };
const today = (o: OmdbView) => `movo asked about ${many(o.asked, 'title')}. It stops at ${o.most}, and a free key allows 1,000`;

/** "From this morning. 1.7 million titles in 14 MB" */
function list(i: ImdbView) {
  if (!i.on) return 'Off';
  if (!i.madeAt) return i.state === 'away' ? 'Nothing is here yet' : 'Comes when somebody opens the page of a title';
  const at = new Date(i.madeAt), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  const from = days < 1 ? (at.getHours() < 12 ? 'this morning' : 'today') : days === 1 ? 'yesterday' : at.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  return `From ${from}. ${i.titles >= 1e6 ? `${(i.titles / 1e6).toFixed(1)} million titles` : many(i.titles, 'title')} in ${gb(i.bytes)}`;
}
