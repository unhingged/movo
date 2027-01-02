import type { PersonView } from '@/api/types';
import type { Home, Homes } from './homes';

export type StepName = 'first' | 'find' | 'homes' | 'code' | 'name' | 'type' | 'invite';
/** What every step can do. go: to the next one, and Back comes back from there. */
export interface Way { go: (to: StepName, o?: { replace?: boolean }) => void; pick: (h: Home, o?: { replace?: boolean }) => void; homes: Homes; name: string; yes: (p: PersonView) => void }
