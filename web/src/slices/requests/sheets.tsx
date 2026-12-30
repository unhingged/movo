import { useState } from 'react';
import { ApiProblem, problem } from '../../api/client';
import type { LinkAnswer, OfferView, QuestionChoice, TakeRelease } from '../../api/types';
import { Button, Code, Empty, Field, gb, Group, Guide, Icon, list, Load, Note, Sheet, Tag, useAsk, useToast } from '../../kit';
import { useDo, useLoose, useUndoable } from './api';
import { Choice } from './lines';
import { replaceOld } from './old';
import type { View } from './view';
import { facts, part, res, row, same } from './words';

// ---------- Every release ----------

const MANY = 40;

export function Releases({ p, now, run, onClose }: View & { onClose: () => void }) {
  const sure = useAsk(), [all, setAll] = useState(false), yes = p.offers.filter((o) => o.fits), no = p.offers.filter((o) => !o.fits), shown = all ? no : no.slice(0, MANY), quality = p.choices.all.find((q) => q.id === (p.wish.qualityId ?? p.choices.default))?.name;
  const take = async (o: OfferView) => {
    const old = p.old, no = o.fits ? '' : `movo refused it: ${o.whyNot.join('. ')}.`;
    if ((old || no) && !await sure(old ? replaceOld(old, no && `${no} `) : { title: 'Take it anyway?', text: no, ok: 'Take it' })) return;
    onClose();
    run('take', `Taking the ${[res(o.facts.resolution), 'one'].filter(Boolean).join(' ')}, ${gb(o.size)}${p.wish.start === 'tonight' ? ', tonight at 1:00' : ''}`, { offerId: o.id, anyway: !o.fits, old } satisfies TakeRelease);
  };
  const one = (o: OfferView) => (
    <div className="row rq-rel" key={o.id} data-k={o.id}>
      <span className="body">
        <b>{row(o)}</b><small>{part(o, p.wish)}{facts(o)}</small>
        {o.fits ? <span className="rq-yes"><Icon name="check" /><span>{o.why.map((w, i) => (i && !/^(HDR|4K)/.test(w) ? w.charAt(0).toLowerCase() + w.slice(1) : w)).join(', ') || 'Fits'}</span></span> : <span className="rq-no"><Icon name="close" /><span>{o.whyNot.join('. ')}</span></span>}
        <small className="rq-name"><Code>{o.name}</Code></small>
      </span>
      <span className="rq-acts">{same(o, now) && p.request.release ? <Tag tone="run" icon="check">Chosen</Tag> : <Button label={`Take ${row(o)}, ${gb(o.size)}`} onClick={() => void take(o)}>Take this</Button>}</span>
    </div>
  );
  return (
    <Sheet size="l" title={`Releases of ${p.request.titleName}`} onClose={onClose}>
      <p className="soft rq-flat">What the indexers offer, judged by "{quality}". {yes.length ? 'movo would take the first one.' : 'None of them fits.'}</p>
      {yes.length > 0 && <Group head="Fits">{yes.map(one)}</Group>}
      {no.length > 0 && <Group head="Refused" foot="You can still take one of these for this title only.">{shown.map(one)}</Group>}
      {shown.length < no.length && <Button onClick={() => setAll(true)}>Show all {no.length}</Button>}
    </Sheet>
  );
}

// ---------- A link, a file ----------

export function LinkSheet({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const [link, setLink] = useState(''), [odd, setOdd] = useState<OfferView | null>(null), act = useDo(id), say = useUndoable();
  const send = () => act.mutate({ act: 'link', body: { link, anyway: !!odd }, done: (a) => { const { doubt } = a as LinkAnswer; if (doubt) return setOdd(doubt); onClose(); say('movo uses your link', id); } });
  if (odd) return (
    <Sheet title="Is this the right one?" onClose={onClose} main={{ label: 'Take it anyway', busy: act.isPending, onClick: send }}>
      <p className="soft rq-lead">movo opened your link, and something about it doesn't fit {title}.</p>
      {problem(act.error, 'link') ?? problem(act.error) ? <Note tone="fail" title={problem(act.error, 'link') ?? problem(act.error)} /> : null}
      <div className="rows"><div className="row rq-rel"><span className="body">
        <b>{row(odd)}</b><small>{facts(odd)}</small>
        {odd.whyNot.map((w) => <span key={w} className="rq-no"><Icon name="close" /><span>{w}</span></span>)}
        <small className="rq-name"><Code>{odd.name}</Code></small>
      </span></div></div>
      <div className="rq-gap" />
      <Button onClick={() => { act.reset(); setOdd(null); }}>Use another link</Button>
    </Sheet>
  );
  return (
    <Sheet title="Use a link" onClose={onClose} main={{ label: 'Get it', busy: act.isPending, disabled: !link.trim(), onClick: send }}>
      <p className="soft rq-lead">For a release you found yourself. movo downloads it, checks that it's {title}, and files it like any other.</p>
      {problem(act.error) && <Note tone="fail" title={problem(act.error)} />}
      <Guide steps={[
        { title: 'Open the page of the release', text: 'On the site where you found it.' },
        { title: 'Copy its link', text: 'The magnet link, or the link of the download button. That one ends in .torrent or .nzb.' },
        { title: 'Paste it here', children: <Field label="Link" value={link} onChange={setLink} hint="magnet:?xt=…" mode="url" error={problem(act.error, 'link')} /> },
      ]} />
    </Sheet>
  );
}

const FEW = 60;

export function FileSheet({ id, by, onClose }: { id: string; by: { name: string }[]; onClose: () => void }) {
  const files = useLoose(id), [path, setPath] = useState<string>(), [q, setQ] = useState(''), act = useDo(id), say = useUndoable(), all = files.data ?? [], now = path ?? all.find((f) => f.fits)?.path;
  const found = all.filter((f) => f.name.toLowerCase().includes(q.trim().toLowerCase())), dirs = [...new Set(all.map((f) => f.path.slice(0, -f.name.length - 1)))], wrong = problem(act.error, 'path') ?? problem(act.error);
  const send = () => act.mutate({ act: 'file', body: { path: now }, done: () => { onClose(); say('movo files the one you have', id); } }, { onError: () => void files.refetch() });
  return (
    <Sheet title="Use a file you have" onClose={onClose} main={all.length ? { label: 'Use this file', busy: act.isPending, disabled: !now, onClick: send } : undefined}>
      <p className="soft rq-lead">Nothing is downloaded. movo names the file, puts it in the library and tells {list(by.map((p) => p.name)) || 'nobody'}.</p>
      {/* With an empty list the page below says the same */}
      {wrong && !(act.error instanceof ApiProblem && act.error.code === 'client' && !all.length) && <Note tone="fail" title={wrong} />}
      <Load of={files}>
        {() => all.length ? (
          <>
            {all.length > 12 && <Field label="Find a file" value={q} onChange={setQ} hint="Part of its name" mode="search" />}
            <div className="rows" role="radiogroup" aria-label="Files">
              {found.slice(0, FEW).map((f) => <Choice key={f.path} on={f.path === now} title={<span className="rq-break">{f.name}</span>} sub={`${gb(f.size)}. ${f.fits ? 'The name fits' : "The name doesn't fit"}`} onClick={() => setPath(f.path)} />)}
            </div>
            <p className="soft rq-lead rq-under">{found.length > FEW ? `The first ${FEW} of ${found.length}. Type part of the name to find another. ` : !found.length ? 'No file has this in its name. ' : ''}These are in {list(dirs)} and belong to no request.</p>
          </>
        ) : (
          // It can also mean that nobody knows right now, so it doesn't say that there are none
          <Empty icon="folder" title="movo sees no file it can use" action={<Button icon="refresh" busy={files.isFetching} onClick={() => void files.refetch()}>Look again</Button>}>It looks in the folder for finished downloads, and only takes what is complete and belongs to no request. The download app has to answer first, so movo can tell what is complete.</Empty>
        )}
      </Load>
    </Sheet>
  );
}

// ---------- A question ----------

export function AskSheet({ id, name, questions, onClose }: { id: string; name: string; questions: QuestionChoice[]; onClose: () => void }) {
  const [kind, setKind] = useState(questions[0]?.kind), act = useDo(id), toast = useToast();
  return (
    <Sheet size="s" title={`Ask ${name}`} onClose={onClose} main={{ label: 'Send', busy: act.isPending, disabled: !kind, onClick: () => act.mutate({ act: 'ask', body: { kind }, done: () => { onClose(); toast(`${name} gets the question`); } }) }}>
      <p className="soft rq-lead">They get a message and answer yes or no. A yes changes the request by itself.</p>
      {problem(act.error) && <Note tone="fail" title={problem(act.error)} />}
      <div className="rows" role="radiogroup" aria-label="Question">{questions.map((q) => <Choice key={q.kind} on={q.kind === kind} title={q.text} onClick={() => setKind(q.kind)} />)}</div>
      <div className="rq-gap" />
    </Sheet>
  );
}
