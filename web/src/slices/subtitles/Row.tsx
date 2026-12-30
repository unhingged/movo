import { Group, Row } from '../../kit';
import { useMineSub } from './api';

/** The slot "account-more": what this person reads. */
export default function MineRow({ open }: { open: (what: 'reads') => void }) {
  const sub = useMineSub();
  return sub ? <Group><Row icon="captions" title="What I read" sub={sub} onClick={() => open('reads')} /></Group> : null;
}
