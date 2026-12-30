import type { ComponentType } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import type { TitleCard } from '../api/types';
import { Go, Load, Page, Poster } from '../kit';
import { Featured, useFeatured } from '../slices/catalogue/Featured';
import '../slices/catalogue/catalogue.css';
import Kit, { films } from './Kit';
import Motion from './Motion';

const Cards = () => <div className="shelf">{films.map(([id, name]) => <Go key={id} className="card" data-k={`c-${id}`} to={`/kit/title/${id}`}><Poster id={id} title={name} quiet /><b>{name}</b><small>2024</small></Go>)}</div>;
const Shelf = ({ title, lit }: { title: string; lit: string }) => <Page title={title} wide light={[lit, 0.42]}><Cards /></Page>;

// The section that leads Discover, with made-up titles
const LEAD = ([['shogun', 'Shōgun'], ['dune', 'Dune']] as const).map(([id, name]): TitleCard => ({ id, name, kind: 'series', year: 2024, overview: '', rating: 8.5, genres: ['Drama'], standing: { kind: 'none', requestId: null, state: null, seasonsHere: 0, seasonsMissing: 0, percent: 0, stuck: null, holdUntil: null, paused: false }, hasPoster: true, hasBackdrop: false, hasLettering: false, minutes: null, seasons: 1, comes: null }));
function Discover() {
  const of = useFeatured(LEAD);
  return <Page title="Discover" wide light={[of.title!.id, 0.95]}><Featured of={of} over="Popular this week">{null}</Featured><Cards /></Page>;
}

function Title() {
  const id = useParams().id!;
  return <Page title={id} art light={[id, 1]}><div className="kit-title" data-land="full" data-ghost=""><Poster id={id} title={id} /></div><h1>{id}</h1><Cards /><Cards /></Page>;
}

function Loads() {
  const made = useQuery({ queryKey: ['made-up'], queryFn: () => api<{ text: string }>('GET', '/made-up') });
  return <Page title="Loads"><Load of={made}>{(d) => <p>{d.text}</p>}</Load></Page>;
}

export const pages: Record<string, ComponentType> = {
  '': Kit,
  motion: Motion,
  'title/:id': Title,
  library: () => <Shelf title="Library" lit="arrival" />,
  discover: Discover,
  people: () => <Page title="People"><p className="soft">Nobody here.</p></Page>,
  loads: Loads,
  requests: () => <Page title="Requests"><p className="soft">Nothing here.</p></Page>,
};
