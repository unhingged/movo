import { openSheet } from '../tv/stage/Sheet';
import type { View } from './flow';
import { Address, Ways } from './Ways.tv';

/** On a TV every one of them is a sheet of its own, one over the other. Back closes the one on top. It isn't in go.tv.ts: the sheets need that one, and this one needs the sheets. */
export const openWays = (view: View, _alone = false) => void openSheet(() => (view === 'address' || view === 'new' ? <Address own={view === 'address'} /> : <Ways />));
