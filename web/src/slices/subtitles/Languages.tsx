import { problem } from '../../api/client';
import type { SubtitleSettings } from '../../api/types';
import { Face, Group, Note, Row, Sheet } from '../../kit';
import { useSaveSettings } from './api';
import { Chips, Switch } from './pieces';
import { inOrder, names } from './words';

export function Languages({ of: s, onClose }: { of: SubtitleSettings; onClose: () => void }) {
  const save = useSaveSettings(), one = inOrder(s.all).find((l) => l.code === s.home[0])?.name ?? 'English';
  return (
    <Sheet title="Languages at home" onClose={onClose}>
      {problem(save.error) && <Note tone="fail" title={problem(save.error)} />}
      <section className="group"><h2>For every film and series</h2><Chips all={s.all} chosen={s.home} onChange={(home) => save.mutate({ home })} /><p className="foot">movo gets each of these. Two are plenty for most homes, because each one counts towards the day's limit.</p></section>
      <Group head="Which kind">
        <Switch title="Skip what the film speaks" sub={`No ${one} subtitles for a film with ${one} sound`} on={s.skip} onChange={(skip) => save.mutate({ skip })} />
        <Switch title="Translate foreign words and signs" sub="For scenes where somebody speaks another language. A film without any is fine too" on={s.foreign} onChange={(foreign) => save.mutate({ foreign })} />
        <Switch title="Describe sounds" sub="For people who don't hear well: a door slams, music plays" on={s.sounds} onChange={(sounds) => save.mutate({ sounds })} />
      </Group>
      <Group head="People who read something else">
        {s.readers.length ? s.readers.map((r) => <Row key={r.person.id} img={<Face of={r.person} />} title={r.person.name} sub={`${names(r.languages)}${r.sounds ? ', with sounds described' : ''}, for what they ask for`} />) : <Row icon="people" title="Nobody has chosen their own" sub="Everybody can, under Account" />}
      </Group>
    </Sheet>
  );
}
