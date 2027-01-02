import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Press } from '@/kit';
import { CORNER, Icon, T, type IconName } from '@/look';
import type { PlayFind } from '@/api/types';
import type { Playing } from '@/player';
import { Few } from './rows';
import { Spin } from './Spin';
import { lit, waves } from './waves';

/** Subtitles in a language that this copy doesn't have. Those that somebody reads stand here one by one, the others behind "Another language". movo looks while the film goes on. */
export function Finds({ p, onTouch }: { p: Playing; onTouch: () => void }) {
  const id = p.film?.id, [all, setAll] = useState(false), list = p.film?.finds ?? [], shown = list.filter((l) => l.reads || all || l.state !== 'missing');
  useEffect(() => { setAll(false); }, [id]);
  if (!list.length) return null;
  return (
    <Few top={8}>
      {shown.map((l) => <Lost key={l.language.code} find={l} onFind={() => { p.find(l.language.code); onTouch(); }} />)}
      {shown.length < list.length && <Row icon="plus" name="Another language" onPress={() => { setAll(true); onTouch(); }} />}
    </Few>
  );
}

function Lost({ find: l, onFind }: { find: PlayFind; onFind: () => void }) {
  const name = l.language.name;
  if (l.state === 'looking') return (
    <View accessible accessibilityRole="progressbar" accessibilityLiveRegion="polite" accessibilityLabel={`Looking for ${name}. You can go on watching meanwhile.`} style={ROW}><Spin /><Words name={`Looking for ${name}`} says="You can go on watching meanwhile." /></View>
  );
  // It says why itself: there are none, or the site has a limit for a day. Looking again is allowed
  return <Row icon="search" name={`Find ${name}`} says={l.why ?? 'movo looks for some that fit this copy.'} onPress={onFind} />;
}

const ROW = { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 7, paddingHorizontal: 12, borderRadius: CORNER.card(14, -4) } as const;
const Words = ({ name, says }: { name: string; says?: string }) => <View style={{ flex: 1 }}><T style={{ fontSize: 16, lineHeight: 21, fontWeight: '600' }}>{name}</T>{says ? <T kind="small" tone="label2" style={{ fontSize: 14, lineHeight: 18 }}>{says}</T> : null}</View>;
const Row = ({ icon, name, says, onPress }: { icon: IconName; name: string; says?: string; onPress: () => void }) => (
  <Press {...waves(CORNER.card(14, -4))} label={says ? `${name}. ${says}` : name} onPress={onPress} round={CORNER.card(14, -4)} sink={0.985}>
    {({ pressed }) => <View collapsable={false} style={[ROW, lit(pressed) && { backgroundColor: 'rgba(255,255,255,.08)' }]}><Icon name={icon} size={20} tone="label2" /><Words name={name} says={says} /></View>}
  </Press>
);
