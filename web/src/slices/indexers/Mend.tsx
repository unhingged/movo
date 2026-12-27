import type { IndexerView } from '../../api/types';
import { mends, useSheets } from './List';
import './indexers.css';

/** The sheet of one indexer in trouble, on a page of another part. */
export default function Mend({ of, onClose }: { of: IndexerView; onClose: () => void }) {
  return useSheets({ first: mends(of), onClose }).sheets;
}
