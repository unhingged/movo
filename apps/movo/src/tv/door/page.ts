import { createContext, useContext, type ComponentRef } from 'react';
import type { View } from 'react-native';

export type Ref = ComponentRef<typeof View>;
/** Everything on the page that can be chosen, by its name, and what is chosen now. */
export interface Page { on: string | null; at: (id: string) => void; keep: (id: string) => (v: Ref | null) => void }
export const Here = createContext<Page>({ on: null, at: () => {}, keep: () => () => {} });
export const usePage = () => useContext(Here);

/** The last button of the keyboard: what it says, and whether there is something to go on with. */
export interface GoOn { label: string; ready: boolean; busy?: boolean; press: () => void }
