import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Group, Note, Poster, Press, Sheet } from '@/kit';
import { FIXED, haptic, Icon, SIZE, T, useColours } from '@/look';
import { last, type Ask } from './model';

/** The clear ones, from the page with the questions. A sheet has no other way to get a list and to say what was chosen. */
export const clearing: { of: Ask[]; yes: (some: Ask[]) => void } = { of: [], yes: () => undefined };

/** Everything that gets a yes is in the list first, and each can be taken out. */
export function ClearSheet() {
  const router = useRouter(), c = useColours(), [of] = useState(clearing.of), [off, setOff] = useState<string[]>([]), some = of.filter((q) => !off.includes(q.id)), n = some.length;
  if (!of.length) return <Sheet title="The clear ones" cancel="Close"><Note title="Nothing is left to say yes to" /></Sheet>;
  return (
    <Sheet title="The clear ones" ok={n === 1 ? 'Yes to this one' : `Yes to ${n === of.length ? 'all ' : ''}${n}`} off={!n} onOk={() => { router.back(); clearing.yes(some); }}>
      <T tone="label2" style={{ marginHorizontal: 4, marginBottom: 14 }}>The name fits, and nothing speaks against it. Take out what looks wrong.</T>
      <Group>{of.map((q) => {
        const on = !off.includes(q.id), t = q.title!, more = q.files > 1 ? ` and ${q.files - 1} more` : '';
        return (
          <Press key={q.id} role="checkbox" state={{ checked: on }} label={`${t.name}, ${t.year ?? ''}, ${last(q.file)}${more}`} round={12} sink={1} onPress={() => { haptic.choose(); setOff(on ? [...off, q.id] : off.filter((x) => x !== q.id)); }}>
            <View style={{ minHeight: SIZE.row, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 }}>
              <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.key : undefined, borderWidth: on ? 0 : 1.5, borderColor: c.label3 }}>{on && <Icon name="check" size={13} color={c.onkey} bold={3.2} />}</View>
              <Poster id={t.id} title={t.name} size="s" quiet none={t.none} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T kind="strong">{t.name}{t.year != null && <T tone="label2">{` ${t.year}`}</T>}</T>
                <T kind="small" tone="label2" style={{ fontFamily: FIXED }}>{last(q.file)}{more}</T>
              </View>
            </View>
          </Press>
        );
      })}</Group>
    </Sheet>
  );
}
