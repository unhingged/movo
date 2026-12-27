import type { ComponentType } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { Go, Load, Page, Poster } from '../kit';
import Kit, { films } from './Kit';
import Motion from './Motion';

const Cards = () => <div className="shelf">{films.map(([id, name]) => <Go key={id} className="card" data-k={`c-${id}`} to={`/kit/title/${id}`}><Poster id={id} title={name} quiet /><b>{name}</b><small>2024</small></Go>)}</div>;
const Shelf = ({ title, lit }: { title: string; lit: string }) => <Page title={title} wide light={[lit, 0.42]}><Cards /></Page>;

function Title() {
  const id = useParams().id!;
  return <Page title={id} art light={[id, 1]}><div className="kit-title" data-land=""><Poster id={id} title={id} /></div><h1>{id}</h1><Cards /><Cards /></Page>;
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
  discover: () => <Shelf title="Discover" lit="dune" />,
  people: () => <Page title="People"><p className="soft">Nobody here.</p></Page>,
  loads: Loads,
  requests: () => <Page title="Requests"><p className="soft">Nothing here.</p></Page>,
};
