import { runs, usePerson } from '../../api/me';
import type { Reach } from '../../api/types';
import { Note } from '../../kit';
import Address from './Address';
import { WORKS } from './api';

/** Whether another device can open it at all. */
export const leaves = (reach: Reach) => reach === 'anywhere' || reach === 'home';

/** How far a link works. When it leads to localhost, whoever runs movo types the address that others can use, and onKnown makes the link again. */
export function ReachNote({ reach, home = WORKS.home, className, onKnown }: { reach: Reach; home?: string; className?: string; onKnown?: () => void }) {
  const may = runs(usePerson());
  if (leaves(reach)) return <p className={`soft ${className}`}>{reach === 'home' ? home : WORKS[reach]}</p>;
  const say = reach === 'here' ? '' : may ? " Type this computer's address, and movo uses it from now on, in its messages too." : " Open movo by this computer's address in your network, then look here again.";
  return <><Note tone="need" title="This only works on this computer">{`${WORKS[reach]}${say}`}</Note>{reach === 'unknown' && may && <Address onKnown={onKnown} />}</>;
}
