import { useState } from 'react';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Spot } from '../stage/Spot';
import { useInk, W } from '../stage/W';
import { pt } from '../stage/pt';
import { usePage } from './page';
import { Come, Head, Lead, Over } from './parts';

export const Top = ({ over, head, lead, children }: { over?: string; head: string; lead: string; children: ReactNode }) => <Come style={{ position: 'absolute', left: pt(48), right: pt(48), top: pt(40) }}>{over && <Over>{over}</Over>}<Head size={36} high={40}>{head}</Head><Lead size={17} after={6}>{lead}</Lead>{children}</Come>;
/** A button of words only, under the fields. */
export function Quiet({ id, children, label, onPress }: { id: string; children: string; label?: string; onPress: () => void }) {
  const { at, keep } = usePage(), [on, setOn] = useState(false);
  return <View style={{ height: pt(48), marginTop: pt(10), justifyContent: 'center', alignItems: 'flex-start' }}><Spot ref={keep(id)} look="button" round={pt(22)} label={label ?? children} onFocus={() => { setOn(true); at(id); }} onBlur={() => setOn(false)} onPress={onPress} style={{ marginLeft: pt(on ? 4 : -14) }} inner={{ height: pt(44), paddingHorizontal: pt(18), justifyContent: 'center' }}><Words>{children}</Words></Spot></View>;
}
const Words = ({ children }: { children: string }) => { const c = useInk(); return <W size={16} high={22} weight="600" numberOfLines={1} style={{ color: c.label }}>{children}</W>; };

