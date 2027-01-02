import { useRouter } from 'expo-router';
import type { Need } from '@/api/needs';
import { Poster, Row } from '@/kit';

/** Something that needs whoever runs movo. Pressing it leads to the place that helps. */
export function NeedRow({ of: n }: { of: Need }) {
  const router = useRouter();
  return <Row title={n.title} sub={n.text} {...(n.poster ? { img: <Poster id={n.poster.id} title={n.poster.name} size="s" quiet /> } : { icon: n.icon, tone: n.tone })} onPress={() => router.push(n.go)} />;
}
