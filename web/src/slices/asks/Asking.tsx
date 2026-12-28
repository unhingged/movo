import type { CheckWhen } from '../../api/types';
import { Seg } from '../../kit';
import { useTags, useTagsChange } from '../downloads/api';

const WHEN: Record<CheckWhen, string> = { unsure: "movo files what it's sure about, and asks about the rest.", always: 'Nothing goes into the library before somebody looked at it.', never: 'movo files everything by its best guess. You can still correct it afterwards.' };

/** How often movo asks about downloads. */
export function Asking() {
  const ask = useTags().data?.ask, change = useTagsChange(), now = (change.isPending ? change.variables.ask : null) ?? ask;
  return !now ? null : (
    <section className="group">
      <h2>When movo asks</h2>
      <Seg label="When movo asks" value={now} items={[['unsure', 'When unsure'], ['always', 'Always'], ['never', 'Never']]} onChange={(when) => change.mutate({ ask: when })} />
      <p className="fi-foot">{WHEN[now]}</p>
    </section>
  );
}
