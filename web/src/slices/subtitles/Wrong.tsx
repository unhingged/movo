import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, keep, problem } from '../../api/client';
import type { SayWrong, SubtitleWrong, WrongAnswered } from '../../api/types';
import { Note, Sheet } from '../../kit';
import { Choice } from '../requests/lines';
import { again, path, spot as fields, works } from './api';
import { at, follow, mark } from './follow';
import type { OneProps } from './One';
import { End } from './pieces';
import { useOpenWindow } from './window';
import { film } from './words';

const WHAT: [SubtitleWrong, string, string][] = [['step', "They're out of step", 'The words come too early or too late'], ['letters', 'Some letters look wrong', 'An õ where an ő should be'], ['other', "They don't belong to this", 'Another film, episode or language'], ['poor', 'The translation is bad', 'Hard to follow, or made by a machine']];

/** Each answer leads to something movo does at once. */
export function Wrong({ of: t, lang: { language: l }, spot, piece: x, onClose }: OneProps & { onClose: () => void }) {
  // What is inside the video file, movo doesn't change. It can only put others next to it
  const inside = x.state === 'inside', all = inside ? WHAT.slice(2) : WHAT, [what, setWhat] = useState<SubtitleWrong>(all[0]![0]), open = useOpenWindow(), here = { on: 'one', lang: l.code, spot } as const;
  const send = useMutation({
    mutationFn: () => api<WrongAnswered>('POST', path(t.titleId, l.code, '/wrong'), { what, ...fields(spot) } satisfies SayWrong),
    onSuccess: async ({ outcome, letters, piece }) => {
      if (outcome === 'replacing') follow({ id: t.titleId, lang: l, spots: [at(x)], spot, tried: x.tries, was: mark(x) });
      // The answer already says how it is now, so the window doesn't wait for the page behind it
      await keep(['subtitles', 'title', t.titleId], { ...t, languages: t.languages.map((y) => (y.language.code === l.code ? { ...y, pieces: y.pieces.map((p) => (at(p) === at(x) ? piece : p)) } : y)) });
      open(here, outcome === 'fixed' ? { title: 'The letters are right now', text: `${letters} were wrong. õ is ő again, and û is ű.` } : outcome === 'right' ? { title: 'movo finds no wrong letters', text: 'If they still look wrong, choose others.' } : outcome === 'noted' ? { title: 'movo wrote it down', text: 'It looks for others as soon as it may ask again. These stay until then.' } : undefined);
      void again();
    },
  });
  return (
    <Sheet size="s" title="What is wrong?" onClose={onClose} main={{ label: inside ? 'Find others' : 'Fix it', busy: works(send), onClick: () => (what === 'step' ? open({ on: 'time', lang: l.code, spot }) : send.mutate()) }}>
      {problem(send.error) && <Note tone="fail" title={problem(send.error)} />}
      <div className="rows" role="radiogroup" aria-label="What is wrong">{all.map(([k, title, sub]) => <Choice key={k} on={k === what} title={title} sub={sub} onClick={() => setWhat(k)} />)}</div>
      <End>{inside ? `These are part of the video file, and movo doesn't change that. It looks for others and puts them next to the ${film(t.kind)}.` : 'movo keeps what was there, so nothing gets lost.'}</End>
    </Sheet>
  );
}
