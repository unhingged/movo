import { useMutation, useQuery } from '@tanstack/react-query';
import { api, problem } from '../../api/client';
import type { SubtitleDone, SubtitleOffer, SubtitleOffers, SubtitleReason } from '../../api/types';
import { Button, Empty, Icon, Load, Note, Sheet, Tag, useToast, type IconName } from '../../kit';
import { again, path, useUndo, works } from './api';
import type { OneProps } from './One';
import { Credit, End } from './pieces';
import { useOpenWindow } from './window';
import { film, lower, state } from './words';

const WHY: Record<SubtitleReason['tone'], [IconName, string, string]> = { good: ['check', 'Good', ''], know: ['info', 'Good to know', 'sb-hmm'], bad: ['close', 'Not good', 'sb-not'] };

/** Choosing by hand, with the reasons in plain words. */
export function Pick(p: OneProps & { onClose: () => void }) {
  const { of: t, lang: { language: l }, spot, piece: x, seen: s, onClose } = p, can = s.view.service === 'fine' && s.view.left !== 0, open = useOpenWindow(), toast = useToast(), { undo } = useUndo();
  // Not among what a message from the server asks again: the list would change under somebody's hand
  const offers = useQuery({ queryKey: ['subtitle-offers', t.titleId, l.code, spot?.season, spot?.episode], queryFn: () => api<SubtitleOffers>('GET', path(t.titleId, l.code, '/offers', spot)), enabled: can, staleTime: Infinity, gcTime: 0, retry: false });
  const take = useMutation({ mutationFn: (o: SubtitleOffer) => api<SubtitleDone>('POST', path(t.titleId, l.code, `/offers/${encodeURIComponent(o.id)}`, spot)), onSuccess: async (d) => { await again(); open(null); toast(`${l.name} subtitles are next to the ${film(t.kind)}`, undo(d.undo)); } }), title = `Choose ${l.name} subtitles`;
  if (!can && !works(take)) return <Sheet title={title} cancel="Cancel" onClose={onClose}><Note title="movo can't get any right now">{state({ ...x, state: s.view.service === 'fine' ? 'usedUp' : s.view.service }, l.name, s).sub}.</Note></Sheet>;
  return (
    <Sheet title={title} cancel="Cancel" onClose={onClose}>
      {problem(take.error) && <Note tone="fail" title={problem(take.error)} />}
      <Load of={offers}>
        {({ offers: all, noneFits, left }) => (all.length ? (
          <>
            <p className="soft rq-lead">{noneFits ? 'Nothing fits well. These are the ones movo passed over, and why.' : 'The best one is on top. Under each you see why it fits, or why not.'}</p>
            <div className="rows sb-offers">
              {all.map((o) => { const busy = works(take) && take.variables?.id === o.id; return (
                <div key={o.id} className="row sb-offer" data-k={`of-${o.id}`}>
                  <span className="body"><b>{o.title}{o.best && !noneFits && <Tag tone="ready" icon="star">Best</Tag>}{o.taken && <Tag tone="ready" icon="check">Here now</Tag>}</b>{o.why.map((w) => <span key={w.text} className={`ad-yes ${WHY[w.tone][2]}`}><Icon name={WHY[w.tone][0]} label={WHY[w.tone][1]} /><span>{w.text}</span></span>)}</span>
                  {!o.taken && <Button busy={busy} disabled={works(take)} label={busy ? undefined : `Use the one: ${lower(o.title)}`} onClick={() => take.mutate(o)}>{busy ? 'Getting' : 'Use this'}</Button>}
                </div>
              ); })}
            </div>
            <End>Each one you use counts as 1 of the {left} left today.</End>
            <Credit />
          </>
        ) : <Empty look="strip" icon="captions" title={`No ${l.name} ones yet`} action={s.admin && <Button icon="upload" onClick={() => open({ on: 'file', lang: l.code, spot })}>Put in a file of your own</Button>}>Nobody has made any for this {film(t.kind)}.</Empty>)}
      </Load>
    </Sheet>
  );
}
