import { Poster, useWall } from '../../kit';

/** The posters beside the sign-in: what is popular in the world. Until they are there, and without a key, the wall keeps its twelve empty places. After a backup came back they take a moment, so it asks again. */
export default function DoorWall() {
  const wall = useWall(10_000);
  return Array.from({ length: 12 }, (_, i) => wall?.[i] ?? { id: `m-${i + 1}`, name: '', hasPoster: false }).map((p, i) => <Poster key={i} id={p.id} title={p.name} quiet none={!p.hasPoster} />);
}
