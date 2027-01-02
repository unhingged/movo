import type { Href } from 'expo-router';
import { View } from 'react-native';
import { cardOf, useTitleView } from '@/api/titles';
import { useEdge, usePad } from '@/look';
import { useWhole } from './ahead';
import { Face } from './face';
import { Head } from './folk';
import { PadMe } from '@/phone/pad/title/folk';
import { PadTop } from '@/phone/pad/title/top';

/** What a page shows first, exactly as the page has it: the top of a title with everything that is known by now, or somebody's picture and name. For what lies over the page on Android until it is there. */
export function First({ to }: { to: Href }) {
  const edge = useEdge(), pad = usePad(), Me = pad ? PadMe : Head, { pathname, params } = typeof to === 'object' ? to : {}, p = params as { id?: string; name?: string; pic?: string } | undefined;
  return !p?.id ? null : <View style={{ paddingHorizontal: edge }}>{pathname?.startsWith('/person/') ? <Me id={p.id} name={p.name ?? ''} pic={!!p.pic} /> : <OfTitle id={p.id} />}</View>;
}
function OfTitle({ id }: { id: string }) {
  const card = cardOf(id), t = useTitleView(id).data, whole = useWhole(id, t), pad = usePad(), known = t ?? card ?? { id, name: '', hasPoster: true, hasBackdrop: true, hasLettering: true };
  return pad ? <PadTop of={t} card={card} whole={whole} onCame={nothing} known={known} /> : <Face of={t} card={card} whole={whole} onCame={nothing} known={known} />;
}
const nothing = () => {};
