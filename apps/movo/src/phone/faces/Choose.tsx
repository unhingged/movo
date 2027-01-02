import { View } from 'react-native';
import { useChoosing } from '@/faces/choosing';
import { Face } from '@/faces/Face';
import { Letter } from '@/faces/Letter';
import { called, letterOf, REGULARS } from '@/faces/regulars';
import { Group, Note, Press, Sheet } from '@/kit';
import { SIZE, T, useLarge, usePad, usePane } from '@/look';
import { Grid, press } from './Grid';
import { Tick } from './Tick';

export const SEEN = 'Everybody in this movo sees it.';
const IDS = REGULARS.map((r) => r.id);

/** Your picture: the chosen one large, all of them, and the letter below. Whatever is pressed is chosen at once. */
export function Choose({ onBack }: { /** Where Done leads, when it isn't what lies under the sheet */ onBack?: () => void }) {
  const c = useChoosing(), pad = usePad(), large = useLarge(), { width } = usePane(), { me } = c, first = letterOf(me.name);
  return (
    <Sheet title="Picture" cancel="Done" onCancel={onBack}>
      {c.wrong && <Note tone="fail" title={c.wrong} />}
      <View style={{ alignItems: 'center', paddingTop: 2, paddingBottom: 20 }}>
        <Face of={me} size={pad ? 132 : 148} />
        <T kind="name" center accessibilityLiveRegion="polite" style={{ marginTop: 12, fontSize: 23, lineHeight: 28, letterSpacing: -0.7 }}>{called(c.now, me.name)}</T>
        <T kind="small" tone="label2" center>{SEEN}</T>
      </View>
      <View style={{ paddingHorizontal: 4, paddingTop: 4, paddingBottom: 26 }}><Grid of={c} ids={IDS} columns={pad ? (large ? 4 : 6) : large ? 3 : 4} gap={pad ? [22, 18] : [20, 14]} guess={(pad ? 436 : width - 36) - 8} /></View>
      <Group>
        <Press role="radio" label={`Only the letter. ${first}, on a colour of your own`} state={{ checked: !c.now, selected: !c.now }} sink={1} onPress={() => press(c, null)}>
          <View style={{ minHeight: SIZE.row, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 }}>
            <Letter of={me} size={40} />
            <View style={{ flex: 1, minWidth: 0 }}><T style={{ fontWeight: '600' }}>Only the letter</T><T kind={pad ? 'tiny' : 'small'} tone="label2">{`${first}, on a colour of your own`}</T></View>
            <Tick on={!c.now} />
          </View>
        </Press>
      </Group>
    </Sheet>
  );
}
