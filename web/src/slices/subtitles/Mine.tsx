import { useMutation } from '@tanstack/react-query';
import { api, keep, problem } from '../../api/client';
import type { MySubtitles } from '../../api/types';
import { Button, Group, Load, Note, Sheet, useToast } from '../../kit';
import { again, useMayAct, useMine, useSaveMine } from './api';
import { Chips, End, Switch } from './pieces';
import { names } from './words';

/** The slot "reads": each person chooses the languages they read. */
export default function Mine({ onClose }: { onClose: () => void }) {
  const mine = useMine();
  if (mine.isPending) return null;
  return <Sheet title="What I read" onClose={onClose}><Load of={mine}>{(m) => <Choose of={m} />}</Load></Sheet>;
}

function Choose({ of: m }: { of: MySubtitles }) {
  const save = useSaveMine(), toast = useToast(), asks = useMayAct(), put = (to: Partial<MySubtitles>) => save.mutate({ languages: to.languages ?? m.languages, sounds: to.sounds ?? m.sounds });
  const same = useMutation({ mutationFn: (_: MySubtitles) => api<MySubtitles>('DELETE', '/subtitles/mine'), onSuccess: async (now, was) => { await keep(['subtitles', 'mine'], now); void again(); toast('You get what the home gets', () => save.mutate({ languages: was.languages, sounds: was.sounds })); } }), wrong = problem(save.error) ?? problem(same.error);
  return (
    <>
      {wrong && <Note tone="fail" title={wrong} />}
      <section className="group"><Chips all={m.all} chosen={m.languages} onChange={(languages) => put({ languages })} /><p className="foot">{asks && 'movo gets these for everything you ask for. '}The home gets {names(m.home)} anyway.</p></section>
      <Group><Switch title="Describe sounds for me" sub="A door slams, music plays" on={m.sounds} onChange={(sounds) => put({ sounds })} /></Group>
      {!m.same && <div className="acts sb-acts"><Button icon="home" busy={same.isPending} onClick={() => same.mutate(m)}>Same as the home</Button></div>}
      <End>movo starts with the language you chose last. You change it while you watch.</End>
    </>
  );
}
