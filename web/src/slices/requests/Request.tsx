import { useEffect, useState } from 'react';
import { Navigate, useLocation, useParams } from 'react-router';
import { ApiProblem, problem } from '../../api/client';
import { runs, usePerson } from '../../api/me';
import type { OfferView, OldChoice, OldFile, RequestPage } from '../../api/types';
import { ago, Button, Empty, Face, Field, Frames, Icon, list, Load, many, Note, Page, Poster, say as saying, useAsk, useToast } from '../../kit';
import { failed, useDo, useNote, useParts, useRequest, useUndoable } from './api';
import { Choices, Summary } from './Choices';
import { Decline } from './Decline';
import { deleteOld, OldPath } from './old';
import { Progress, Result } from './Result';
import { AskSheet, FileSheet, LinkSheet, Releases } from './sheets';
import { Cancel, type SheetName, type View } from './view';
import { Ways } from './Ways';
import { cap, onItsWay, pieces, same, what } from './words';
import './requests.css';

export default function Request() {
  const { id = '' } = useParams(), me = usePerson(), at = useLocation().pathname, page = useRequest(id), gone = page.error instanceof ApiProblem && page.error.status === 404;
  if (!runs(me) && at.startsWith('/requests/')) return <Navigate to={me.role === 'member' ? `/mine/${id}` : '/discover'} replace />;
  return (
    <Page title={gone ? 'Request' : page.data?.request.titleName ?? 'Request'} light={page.data?.request.titleId}>
      {gone ? <Empty icon="requests" title="This request is gone" action={<Button to={runs(me) ? '/requests' : '/mine'}>{runs(me) ? 'All requests' : 'My requests'}</Button>}>It was cancelled or removed.</Empty>
        : <Load of={page}>{(p) => <Body key={p.request.id} p={p} />}</Load>}
    </Page>
  );
}

function Body({ p: page }: { p: RequestPage }) {
  const me = usePerson(), admin = runs(me), undoable = useUndoable(), id = page.request.id, act = useDo(id), moves = useParts(id, page.request.state === 'downloading');
  const [picked, setPicked] = useState<OfferView | null>(null), [last, setLast] = useState<string>(), [sheet, setSheet] = useState<SheetName>();
  // The newest percentages, without asking for the whole page again
  const p = moves && page.request.state === 'downloading' ? { ...page, request: { ...page.request, percent: moves.percent, minutesLeft: moves.minutesLeft }, parts: page.parts.map((x) => ({ ...x, percent: moves.parts[x.id] ?? x.percent })) } : page, r = p.request;
  const held = r.state === 'approved' && !!r.holdUntil, open = p.mayChange && (r.state === 'asked' || (admin && (held || (r.state === 'nothing' && p.look.found > 0))));
  const now = open ? p.gets?.offer ?? null : r.release, pick = admin && picked && !same(picked, now) ? p.offers.find((o) => same(o, picked)) ?? null : null;
  // A press that began on the page before somebody else changed it
  useEffect(() => { if (picked && !p.offers.some((o) => same(o, picked))) setPicked(null); }, [p.offers, picked]);

  const run = (name: string, said?: string, body?: unknown) => act.mutate({ act: name, body, done: () => { setPicked(null); if (said) undoable(said, id); } });
  const v: View = { p, admin, me: me.id, open, now, pick, choose: setPicked, last, changed: (k) => { setLast(k); if (k !== 'when') setPicked(null); }, sheet: setSheet, act, run };
  const live = open || !!pick, wrong = failed(act.error), more = r.state !== 'asked' ? p.more : null;
  const rest = (
    <div className="rb-rest">
      {open ? <Choices {...v} /> : <Summary {...v} />}
      <Ways {...v} />
      {r.state !== 'asked' && <Story {...v} />}
      {open && r.state !== 'asked' && <Cancel {...v} />}
    </div>
  );
  return (
    <div className="rq-b">
      {wrong && <Note tone="fail" title={wrong} />}
      {p.fileProblem && <Note tone="need" title="movo couldn't use the file you chose" actions={<Button onClick={() => setSheet('file')}>Choose another file</Button>}>{p.fileProblem}{onItsWay(r.state) && ' Until then it looks for a release.'}</Note>}
      {p.both && admin && <Both {...v} />}
      {p.qualityGone && <Note tone="need" title={`The quality it was asked for is gone, so movo uses "${p.choices.all.find((q) => q.id === p.choices.default)?.name}"`}>{open && 'You can choose another one below.'}</Note>}
      {more && admin && <Note tone="need" title={`${list(more.by.map((x) => x.name))} ${more.by.length > 1 ? 'ask' : 'asks'} for ${pieces(more.seasons, more.episodes)} too`} actions={<><Button busy={act.isPending} onClick={() => run('approve', `Approved. ${list(more.by.map((x) => x.name))} will hear about it.`)}>Approve</Button><Button onClick={() => setSheet('decline')}>Decline</Button></>}>The rest is on its way already.</Note>}
      {more && !admin && <Note tone="off" title={`${cap(pieces(more.seasons, more.episodes))} ${more.seasons.length + more.episodes.length > 1 ? 'wait' : 'waits'} for a yes`}>{p.boss} decides about that. The rest is on its way.</Note>}
      <div className="rb">
        <Who {...v} calm={!live} />
        {live ? <>{rest}<Result {...v} /></> : <><Progress {...v} />{rest}</>}
      </div>
      {sheet === 'decline' && <Decline id={id} title={r.titleName} by={more?.by ?? r.by} onClose={() => setSheet(undefined)} />}
      {sheet === 'releases' && <Releases {...v} onClose={() => setSheet(undefined)} />}
      {sheet === 'link' && <LinkSheet id={id} title={r.titleName} onClose={() => setSheet(undefined)} />}
      {sheet === 'file' && <FileSheet id={id} by={r.by} onClose={() => setSheet(undefined)} />}
      {sheet === 'ask' && <AskSheet id={id} name={r.by[0]?.name ?? ''} questions={p.questions} onClose={() => setSheet(undefined)} />}
    </div>
  );
}

/** movo was to replace a film from before it and didn't, so both are here. */
function Both({ p, act }: View) {
  const sure = useAsk(), toast = useToast(), old = p.old, say = (gone: OldFile | null, said: string) => act.mutate({ act: 'old', body: { delete: gone } satisfies OldChoice, done: () => toast(said) });
  return (
    <Note tone="need" title="Two copies are here" actions={<>
      {old && <Button busy={act.isPending} onClick={() => void sure(deleteOld(old)).then((yes) => { if (yes) say(old, 'The old one is deleted'); })}>Delete the old one</Button>}
      <Button disabled={act.isPending} onClick={() => say(null, 'Both copies stay')}>Keep both</Button>
    </>}>{p.both}{old && <> The older one is <OldPath of={old} />.</>}</Note>
  );
}

// ---------- Who asks, and the question that goes back to them ----------

function Who({ p, me, admin, open, calm, sheet }: View & { calm: boolean }) {
  const r = p.request, mine = r.by[0]?.id === me, names = list(r.by.map((x) => (x.id === me ? 'you' : x.name))), st = saying(r), l = p.askerLeft;
  return (
    <section className="rb-who">
      <Poster id={r.titleId} title={r.titleName} quiet />
      <div>
        <p className="rb-names">{r.by.map((x) => <Face key={x.id} of={x} />)}<b>{names ? `${cap(names)} asked for it` : 'Added by hand'}</b></p>
        <p className="soft">{`${ago(r.askedAt)}. ${l?.limit && l.count != null ? `${mine ? 'You have' : `${r.by[0]!.name} has`} ${l.count} of ${l.limit.count} requests left this ${l.limit.per}` : r.kind === 'series' ? many(p.seasons.filter((s) => s.number > 0).length, 'season') : what(r)}`}</p>
        {p.note && !(mine && open) && <blockquote>{p.note}</blockquote>}
        {!calm && <p className={`rb-state ${st.tone}`}><Frames of={r} /><span>{st.text}</span></p>}
        {admin && p.questions.length > 0 && <Button icon="send" onClick={() => sheet('ask')}>Ask {r.by[0]!.name} something</Button>}
      </div>
      {p.talk.length > 0 && <Talk p={p} me={me} />}
      {mine && open && !admin && <Word p={p} />}
    </section>
  );
}

function Talk({ p, me }: { p: RequestPage; me: string }) {
  const act = useDo(p.request.id), toast = useToast(), answer = (yes: boolean) => act.mutate({ act: 'answer', body: { yes }, done: () => toast('Answer sent') });
  return (
    <div className="rb-talk">
      {p.talk.map((q) => (
        <div className="rq-talk" key={q.id} data-k={`q-${q.id}`}>
          <Face of={q.from} />
          <div>
            <p>{q.text}</p>
            {q.answer !== null ? <small className="rq-said"><Face of={q.to} /><span>{q.to.name}: {q.answer ? q.yes : 'No'}</span></small>
              : q.to.id === me ? <div className="acts"><Button main busy={act.isPending && act.variables.body !== undefined && (act.variables.body as { yes: boolean }).yes} disabled={act.isPending} onClick={() => answer(true)}>Yes</Button><Button disabled={act.isPending} onClick={() => answer(false)}>No</Button></div>
                : <small>Waiting for {q.to.name}</small>}
          </div>
        </div>
      ))}
      {problem(act.error) && <Note tone="fail" title={problem(act.error)} />}
    </div>
  );
}

/** A few words from the person who asks. */
function Word({ p }: { p: RequestPage }) {
  const toast = useToast(), save = useNote(p.request.id), [text, setText] = useState(p.note ?? '');
  return <div className="rb-note"><Field label={`A word to ${p.boss}`} value={text} onChange={setText} hint="For movie night on Friday" error={problem(save.error, 'note') ?? problem(save.error)} end={<Button busy={save.isPending} disabled={text.trim() === (p.note ?? '')} onClick={() => save.mutate(text.trim(), { onSuccess: () => toast(text.trim() ? 'Note saved' : 'Note removed') })}>Save</Button>} /></div>;
}

function Story({ p }: View) {
  const [open, setOpen] = useState(false), steps = p.request.steps;
  return (
    <section className="rb-story">
      <button type="button" className="rb-fold" aria-expanded={open} onClick={() => setOpen(!open)}><h2>What happened</h2><Icon name="down" /></button>
      {open && <ol>{steps.map((s, i) => <li key={i} data-k={`log-${i + 1}`}><span>{s.text}</span><small>{ago(s.at)}</small></li>).reverse()}</ol>}
    </section>
  );
}
