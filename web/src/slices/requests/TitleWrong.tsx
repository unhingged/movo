import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, problem, queries } from '../../api/client';
import { runs, usePerson } from '../../api/me';
import type { AskAnswer, OfferView, OldFile, SwapCopy, WrongKind, WrongPage } from '../../api/types';
import { Button, Field, gb, Group, list, Load, Note, Row, Sheet, useAsk, useToast, Waiting } from '../../kit';
import { useHelp } from '../subtitles/marks';
import { again, useBetter, useTitleAsk, useWrong } from './api';
import { Choice } from './lines';
import { replaceOld } from './old';
import { mins, minutes, res, sound, tag, WRONG } from './words';
import './requests.css';

/** Something is wrong with a title that is here, and a better copy of it. For whoever runs movo these are two rows of the group Catalogue draws. */
export default function TitleWrong({ titleId, season }: { titleId: string; season?: number }) {
  const w = useWrong(titleId).data, admin = runs(usePerson()), [sheet, setSheet] = useState<'wrong' | { kind: WrongKind | null }>();
  if (!w?.here || (admin && w.busy)) return null;
  const say = <Row k="wrong" icon="warn" title="Something is wrong with it" sub="Language, subtitles, picture or sound" onClick={() => setSheet('wrong')} />;
  return (
    <>
      {admin ? <><Row k="better" icon="refresh" title="Find another copy" sub={`You have ${[res(w.haveResolution), gb(w.haveSize)].filter(Boolean).join(', ')}`} onClick={() => setSheet({ kind: null })} />{say}</>
        : <Group>{w.mine ? <Row icon="warn" title="You said something is wrong" sub={`${w.boss} knows about it`} /> : say}</Group>}
      {sheet === 'wrong' && <What w={w} admin={admin} onClose={() => setSheet(undefined)} onFind={(kind) => setSheet({ kind })} />}
      {sheet && sheet !== 'wrong' && <Better id={w.titleId} at={season} kind={sheet.kind} onClose={() => setSheet(undefined)} />}
    </>
  );
}

function What({ w, admin, onClose, onFind }: { w: WrongPage; admin: boolean; onClose: () => void; onFind: (kind: WrongKind) => void }) {
  const [kind, setKind] = useState<WrongKind>('language'), toast = useToast(), navigate = useNavigate(), other = admin && kind === 'other', help = useHelp(w.titleId), helps = kind === 'subtitles' && help, send = useMutation({ mutationFn: () => api('POST', '/wrong', { titleId: w.titleId, kind }), onSuccess: () => { void again(); onClose(); toast('Sent. You hear when there is another copy.'); } });
  return (
    <Sheet size="s" title="What is wrong?" onClose={onClose} main={{ label: helps ? 'Go on' : other ? 'Say what it is' : admin ? 'Find another copy' : 'Send', busy: send.isPending, onClick: () => (helps ? (onClose(), helps()) : other ? void navigate(`/checks?title=${encodeURIComponent(w.titleId)}`) : admin ? onFind(kind) : send.mutate()) }}>
      <p className="soft rq-lead">{helps ? `movo helps you with that right now. The ${w.titleId.startsWith('m-') ? 'film' : 'series'} stays as it is.` : other ? 'Then movo files it under the right title.' : admin ? 'movo then looks for a copy without this problem.' : `${w.boss} gets a message and can find another copy.`}</p>
      {problem(send.error) && <Note tone="fail" title={problem(send.error)} />}
      <div className="rows" role="radiogroup" aria-label="What is wrong">{(Object.keys(WRONG) as WrongKind[]).map((k) => <Choice key={k} on={k === kind} title={WRONG[k][0]} sub={WRONG[k][1]} onClick={() => setKind(k)} />)}</div>
      <div className="rq-gap" />
    </Sheet>
  );
}

/** At is the season the page shows. Without it, somebody chooses here. */
export function Better({ id, at, kind, onClose }: { id: string; at?: number; kind: WrongKind | null; onClose: () => void }) {
  const here = useTitleAsk(id, true).data?.seasons.filter((s) => s.here > 0).map((s) => s.number) ?? [], [picked, setPicked] = useState<number>(), known = at != null && here.includes(at), season = known ? at : picked ?? here.at(-1) ?? null, copies = useBetter(id, season, kind), toast = useToast(), sure = useAsk();
  const swap = useMutation({ mutationFn: ({ o, old }: { o: OfferView; old: OldFile | null }) => api<AskAnswer>('POST', `/requests/title/${encodeURIComponent(id)}/better`, { offerId: o.id, season, kind, old } satisfies SwapCopy), onSuccess: (_, { o }) => {
    void queries.invalidateQueries({ queryKey: ['titles'] }); void again(); onClose(); toast(`Getting the ${res(o.facts.resolution) || 'other'} one, ${gb(o.size)}`);
  } });
  const get = async (o: OfferView, old: OldFile | null) => { if (!old || await sure(replaceOld(old))) swap.mutate({ o, old }); };
  return (
    <Sheet title="Find another copy" onClose={onClose}>
      {here.length > 1 && !known && <Field label="Season" value={String(season)} onChange={(s) => setPicked(Number(s))} options={here.map((n) => [String(n), n ? `Season ${n}` : 'Specials'])} />}
      {problem(swap.error) && <Note tone="fail" title={problem(swap.error)} />}
      <Load of={copies}>
        {(b) => (
          <>
            <p className="soft rq-lead">{season ? `For season ${season}. ` : ''}You have {[res(b.haveResolution), gb(b.haveSize)].filter(Boolean).join(', ')}{b.haveLanguages.length > 0 && `, with ${list(b.haveLanguages)} sound`}. {b.old ? "You had it before movo. Once the new one is in its place, movo deletes it, and this can't be undone." : !b.stays ? 'It stays until the new one is complete.' : season == null ? 'It was there before movo, so it stays where it is, beside the new one.' : 'Files that were there before movo stay where they are, beside the new ones.'}</p>
            {b.offers.length > 0 ? (
              <Group head={b.language ? `With ${b.language} sound` : 'What the indexers have'}>
                {b.offers.map((o) => { const m = minutes(o.size, b.speed); return <Row key={o.id} k={o.id} title={tag(o)} sub={[gb(o.size), sound(o.facts), m && `ready in ${mins(m)}`].filter(Boolean).join(', ')} trail={<Button busy={swap.isPending && swap.variables.o.id === o.id} disabled={swap.isPending} label={`Get ${tag(o)}, ${gb(o.size)}`} onClick={() => void get(o, b.old)}>Get this</Button>} />; })}
              </Group>
            ) : b.looking ? <Waiting /> : <Note tone="run" title="Nothing better right now">{b.language ? `No copy with ${b.language} sound is out there. movo looks again every few hours.` : 'You have the best copy movo can find.'}</Note>}
          </>
        )}
      </Load>
    </Sheet>
  );
}
