import { useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { runs, usePerson } from '../../api/me';
import type { EpisodeRef, TitleAsk } from '../../api/types';
import { Button, list, Note, useToast } from '../../kit';
import { failed, requestPath, useAskFor, useDo, useTitleAsk, useUndoable } from './api';
import { AskFor } from './AskFor';
import { season, span } from './words';
import './requests.css';

/** What somebody can do about a title. The first button is the main one, unless it can be watched already. second: a button of the page that stands next to it. */
export default function TitleAction({ titleId, second }: { titleId: string; second?: ReactNode }) {
  const me = usePerson(), alone = useLocation().pathname.startsWith('/title/'), q = useTitleAsk(titleId, alone), t = q.data, [sheet, setSheet] = useState<number[]>();
  // A page about something else goes on without these buttons
  if (!t) return q.error && alone ? <span className="rq-late"><Button icon="refresh" onClick={() => void q.refetch()}>Try again</Button></span> : null;
  if (!t.mayAsk) return second;
  return <><Buttons t={t} admin={runs(me)} alone={alone} open={setSheet} second={second} />{sheet && <AskFor t={t} chosen={sheet.length ? sheet : undefined} onClose={() => setSheet(undefined)} />}</>;
}

/** Episodes that are out and not here, in a season that is here otherwise. */
const holes = (t: TitleAsk) => t.seasons.filter((s) => s.number > 0).flatMap((s) => s.missing.map((number) => ({ season: s.number, number })));
/** Seasons of which nothing is here. */
export const absent = (t: TitleAsk) => t.seasons.filter((s) => s.number > 0 && !s.here && !s.asked && s.out > 0).map((s) => s.number);
const named = (n: number[]) => (n.length === 1 ? season(n[0]!) : `seasons ${span(n)}`);

/** Asks for single episodes that are missing, and says what comes of it. */
export function useGaps(t: TitleAsk | undefined) {
  const ask = useAskFor(), toast = useToast();
  const get = (episodes: EpisodeRef[]) => {
    if (!t) return;
    if (t.left.count === 0) return toast(`No requests left this ${t.left.limit?.per}`);
    ask.mutate({ ask: { titleId: t.titleId, seasons: null, episodes, qualityId: null }, done: (a) => toast(a.outcome === 'asked' || t.needsYes ? `${t.boss} gets a message` : `movo looks for ${episodes.length === 1 ? `episode ${episodes[0]!.number}` : `${episodes.length} episodes`}`) });
  };
  return { get, busy: ask.isPending, error: ask.error };
}

function Buttons({ t, admin, alone, open, second }: { t: TitleAsk; admin: boolean; alone: boolean; open: (seasons: number[]) => void; second?: ReactNode }) {
  const r = t.request, act = useDo(r?.id ?? ''), gaps = useGaps(t), say = useUndoable(), here = t.seasons.some((s) => s.here > 0) || (t.kind === 'movie' && t.here), get = admin ? 'Get' : 'Ask for';
  const gone = here ? holes(t) : [], no = here ? absent(t) : [], early = !!r && ['asked', 'approved', 'searching'].includes(r.state), wrong = failed(act.error ?? gaps.error);
  const l: ((main: boolean) => ReactNode)[] = [], add = (b: (main: boolean) => ReactNode) => l.push(b);
  const press = (name: string, done: string) => act.mutate({ act: name, done: () => say(done, r!.id!) });

  if (alone && r?.id && admin && r.state === 'asked') add((main) => <Button key="yes" main={main} icon="check" busy={act.isPending} onClick={() => press('approve', `Approved. ${list(r.by.map((p) => p.name))} will hear about it.`)}>Approve</Button>);
  if (r?.id && (admin || (alone && t.mine))) add((main) => <Button key="open" main={main} to={requestPath(r.id!)}>{admin ? 'Open the request' : "See how it's going"}</Button>);
  if (r && !t.mine && !admin) add((main) => <Button key="too" main={main} icon="plus" onClick={() => open([])}>Ask for it too</Button>);
  if (!r && !here) add((main) => <Button key="ask" main={main} icon={admin ? 'download' : 'plus'} onClick={() => open([])}>{admin ? 'Get it' : t.wasDeclined ? 'Ask again' : 'Ask for it'}</Button>);
  if (alone && !r && gone.length) add((main) => <Button key="gaps" main={main} icon="search" busy={gaps.busy} onClick={() => gaps.get(gone)}>{admin ? 'Look for' : 'Ask for'} {gone.length === 1 ? 'it' : gone.length === 2 ? 'both' : `all ${gone.length}`}</Button>);
  else if (!r && no.length) add((main) => <Button key="more" main={main} icon="plus" onClick={() => open(no.length === 1 ? no : [])}>{!alone || no.length < 3 ? `${get} ${named(no)}` : `${get} more seasons`}</Button>);
  if (r?.id && t.mine && early && !(admin && alone)) add(() => <Button key="back" busy={act.isPending} onClick={() => press('cancel', r.by.length > 1 ? `You left the request for ${t.titleName}` : `${t.titleName} was withdrawn`)}>Withdraw</Button>);
  return (
    <>
      {l[0]?.(!here)}
      {second}
      {l.slice(1).map((b) => b(false))}
      {wrong && <div className="rq-late"><Note tone="fail" title={wrong} /></div>}
    </>
  );
}
