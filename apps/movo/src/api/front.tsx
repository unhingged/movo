import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useLayoutEffect, useState, type ReactNode } from 'react';
import type { Patient, Spot } from './breaks';
import { queries } from './client';

/** The same answers as everywhere, and every question that is asked through it says which page it belongs to. */
export class Asker extends QueryClient {
  #all: Patient;
  constructor(all: Patient, readonly spot: Spot) { super({ queryCache: all.getQueryCache(), mutationCache: all.getMutationCache() }); this.#all = all; }
  // The one for all of them listens to the device
  override mount() {}
  override unmount() {}
  override defaultQueryOptions(options: any): any { return options._defaulted ? options : { ...this.#all.defaultQueryOptions(options), spot: this.spot }; }
  override defaultMutationOptions(options: any): any { return this.#all.defaultMutationOptions(options); }
}

/** Around a page, or around what stands around the pages (rank 2). When movo is back, only what is in front is asked again (breaks.ts). on: false while something else covers all of it. over: a sheet. */
export function Front({ children, on = true, rank = 0, over }: { children: ReactNode; on?: boolean; rank?: number; over?: boolean }) {
  const here = useIsFocused() && on, [page] = useState(() => new Asker(queries, { on: here, rank, over }));
  useLayoutEffect(() => queries.turns(page.spot, here), [page, here]);
  useLayoutEffect(() => () => queries.turns(page.spot, false, true), [page]);
  return <QueryClientProvider client={page}>{children}</QueryClientProvider>;
}
