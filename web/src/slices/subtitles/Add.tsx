import { useState } from 'react';
import { problem } from '../../api/client';
import type { TitleSubtitles } from '../../api/types';
import { Field, Group, Note, Row, Sheet } from '../../kit';
import { useLook, useMine, works } from './api';
import { useOpenWindow } from './window';
import { inOrder, state, type Seen } from './words';

/** One more language, only for this film or series. */
export function Add({ of: t, seen: s, onClose }: { of: TitleSubtitles; seen: Seen; onClose: () => void }) {
  const has = t.languages.map((l) => l.language.code), all = inOrder(useMine().data?.all ?? []).filter((l) => !has.includes(l.code)), [picked, setPicked] = useState<string>(), l = all.find((x) => x.code === picked) ?? all[0], open = useOpenWindow(), look = useLook(t), v = s.view, can = v.service === 'fine' && v.left !== 0, ser = t.kind === 'series';
  if (!l) return null;
  const piece = { ...t.languages[0]!.pieces[0]!, state: v.service === 'fine' ? 'usedUp' : v.service } as const, first = t.languages[0]?.pieces[0]?.season ?? 1;
  const go = () => look.mutate({ lang: l, season: ser ? first : null, episodes: null }, { onSuccess: () => open({ on: ser ? 'eps' : 'one', lang: l.code }) });
  return (
    <Sheet size="s" title="Another language" onClose={onClose} main={{ label: 'Look for them', disabled: !can, busy: works(look), onClick: go }}>
      {problem(look.error) && <Note tone="fail" title={problem(look.error)} />}
      <Field label="Language" value={l.code} onChange={setPicked} options={all.map((x) => [x.code, x.name])} help={can ? `Only for this ${ser ? 'series' : 'film'}. ${ser ? 'Each episode' : 'It'} counts as 1${v.left == null ? '' : ` of the ${v.left} left today`}.` : `movo can't look right now. ${state(piece, l.name, s).sub}.`} />
      {s.admin && !ser && <Group><Row icon="upload" title="Put in a file of your own" sub="If you have subtitles from somewhere else" onClick={() => open({ on: 'file', lang: l.code })} /></Group>}
    </Sheet>
  );
}
