import type { ReactNode } from 'react';
import type { IconName } from '../look';

export interface SwipeAct { label: string; icon: IconName; danger?: boolean; onPress: () => void }
/** A remote can't pull anything aside. */
export const Swipe = ({ children }: { acts: SwipeAct[]; children: ReactNode }) => children;
