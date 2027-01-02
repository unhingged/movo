import { View } from 'react-native';
import { problem } from '@/api/client';
import { useTags, useTagsChange } from '@/api/downloads';
import type { CheckWhen } from '@/api/types';
import { Seg, WrongHere } from '@/kit';
import { T } from '@/look';

const WHEN: Record<CheckWhen, string> = { unsure: "movo files what it's sure about, and asks about the rest.", always: 'Nothing goes into the library before somebody looked at it.', never: 'movo files everything by its best guess. You can still correct it afterwards.' };

/** How often movo asks about downloads. */
export function Asking() {
  const ask = useTags().data?.ask, change = useTagsChange(), now = (change.isPending ? change.variables.ask : null) ?? ask;
  return !now ? null : (
    <View style={{ marginBottom: 28 }}>
      <T kind="head" accessibilityRole="header" style={{ marginHorizontal: 4, marginBottom: 10 }}>When movo asks</T>
      <Seg label="When movo asks" value={now} items={[['unsure', 'When unsure'], ['always', 'Always'], ['never', 'Never']]} onChange={(when: CheckWhen) => change.mutate({ ask: when })} />
      <T kind="small" tone="label2" style={{ marginHorizontal: 4, marginTop: 9 }}>{WHEN[now]}</T>
      <WrongHere wrong={problem(change.error)} style={{ marginHorizontal: 4, marginTop: 4 }} />
    </View>
  );
}
