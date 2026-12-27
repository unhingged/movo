import { Poster } from '../../kit';
import { useScan } from './api';
import './catalogue.css';

const PLACES = 30;
/** Where the n-th title lands, so the wall fills all over and not from the top. */
const place = (n: number) => (n * 7 + 3) % PLACES;

/** The wall beside the setup guide. It draws all thirty places itself, and then the guide leaves out its own empty ones. */
export default function Wall() {
  const wall = useScan().data?.wall;
  if (!wall?.length) return null;
  const at = new Map(wall.slice(0, PLACES).map((p, n) => [place(n), { ...p, n }]));
  return Array.from({ length: PLACES }, (_, i) => {
    const p = at.get(i);
    return <span key={i} data-k={`w${i}`} style={{ '--n': p ? -p.n : 9 } as React.CSSProperties}>{p && <Poster key={p.id} id={p.id} title={p.name} quiet none={!p.hasPoster} />}</span>;
  });
}
