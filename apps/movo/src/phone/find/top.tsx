import type { TitleCard } from '@/api/types';

/** What a list knows about a title already, so its page has its name and its picture from the first moment. */
export type Known = Pick<TitleCard, 'id' | 'name' | 'hasPoster' | 'hasBackdrop' | 'hasLettering'>;
export { out } from './out';
export { useSeen } from './todo';
