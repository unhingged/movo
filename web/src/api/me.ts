import { useQuery } from '@tanstack/react-query';
import { api } from './client';
import type { Me, PersonView, Role } from './types';

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api<Me>('GET', '/me') });

/** The person who is signed in. Only on pages that need one, which is every page that isn't bare. */
export function usePerson(): PersonView {
  const person = useMe().data?.person;
  if (!person) throw new Error('This page needs somebody who is signed in.');
  return person;
}

/** People who run movo: they approve, connect and repair. */
export const RUNS: Role[] = ['owner', 'admin'];
export const runs = (person: { role: Role } | null | undefined) => !!person && RUNS.includes(person.role);
