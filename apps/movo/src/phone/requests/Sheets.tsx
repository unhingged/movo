import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View as Box } from 'react-native';
import { ApiProblem, problem } from '@/api/client';
import { useDo, useLoose, useUndoable } from '@/api/requests';
import type { LinkAnswer, OfferView, RequestPage } from '@/api/types';
import { ask, Button, Empty, Field, Group, Load, Note, Row, Sheet, short, Tag, toast } from '@/kit';
import { gb, Icon, list, SIZE, T, type Colour, type IconName } from '@/look';
import { Steps } from '@/phone/parts/Steps';
import { REASONS, reasonFor, releaseSays, useReleases } from './model';
import { Path } from './view';
import { facts, row } from './words';

/* The sheets that lie over the page of a request. Each is a route, so the page underneath only says which one. */
export interface Of { p: RequestPage; id: string }
const Lead = ({ children }: { children: ReactNode }) => <T tone="label2" style={{ marginHorizontal: 4, marginBottom: 16 }}>{children}</T>;
const Mark = ({ icon, tone, children }: { icon: IconName; tone: Colour; children: string }) => <Box style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}><Icon name={icon} size={SIZE.iconSmall} tone={tone} grows /><T kind="small" tone={tone} style={{ flex: 1 }}>{children}</T></Box>;

// ---------- No, with a reason ----------

export function Decline({ p, id }: Of) {
  const router = useRouter(), [why, setWhy] = useState<string | null>(null), [own, setOwn] = useState(''), mine = why === 'own', act = useDo(id), say = useUndoable();
  const send = () => { if (!mine || own.trim()) act.mutate({ act: 'decline', body: { reason: mine ? own.trim() : why }, done: () => { router.back(); say('Declined', id); } }); };
  return (
    <Sheet title={`Decline ${p.request.titleName}`} ok="Decline" danger busy={act.isPending} off={mine && !own.trim()} onOk={send}>
      <Lead>{reasonFor(p)}</Lead>
      {problem(act.error) && <Note tone="fail" title={problem(act.error)!} />}
      <Group>
        <Row title="No reason" chosen={why === null} onPress={() => setWhy(null)} />
        {REASONS.map((r) => <Row key={r} title={r} chosen={why === r} onPress={() => setWhy(r)} />)}
        <Row title="Write your own" chosen={mine} onPress={() => setWhy('own')} />
      </Group>
      {mine && <Field first label="Your reason" value={own} onChange={setOwn} hint="Short and friendly" error={problem(act.error, 'reason')} go="done" onGo={send} />}
    </Sheet>
  );
}

// ---------- Every release ----------

const MANY = 40;

export function Releases({ p }: Of) {
  const router = useRouter(), [all, setAll] = useState(false), { fits: yes, refused: no, says, wrong, busy, take } = useReleases(p, ask, () => router.back()), shown = all ? no : no.slice(0, MANY);
  const one = (o: OfferView) => {
    const { name, facts: about, why, chosen } = releaseSays(o, p);
    return (
      <Box key={o.id} style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 3 }}>
        <T kind="strong">{name}</T>
        <T kind="small" tone="label2">{about}</T>
        <Mark icon={o.fits ? 'check' : 'close'} tone={o.fits ? 'ready' : 'need'}>{why}</Mark>
        <Path>{o.name}</Path>
        <Box style={{ marginTop: 8, flexDirection: 'row' }}>{chosen ? <Tag tone="run" icon="check">Chosen</Tag> : <Button busy={busy === o.id} disabled={!!busy} label={`Take ${name}, ${gb(o.size)}`} onPress={() => void take(o)}>Take this</Button>}</Box>
      </Box>
    );
  };
  return (
    <Sheet title={`Releases of ${p.request.titleName}`} cancel="Close">
      <Lead>{says}</Lead>
      {!!wrong && <Note tone="fail" title={wrong} />}
      {yes.length > 0 && <Group head="Fits">{yes.map(one)}</Group>}
      {no.length > 0 && <Group head="Refused" foot="You can still take one of these for this title only.">{shown.map(one)}</Group>}
      {shown.length < no.length && <Button wide onPress={() => setAll(true)}>{`Show all ${no.length}`}</Button>}
    </Sheet>
  );
}

// ---------- A link, a file ----------

export function LinkSheet({ p, id }: Of) {
  const router = useRouter(), title = p.request.titleName, [link, setLink] = useState(''), [odd, setOdd] = useState<OfferView | null>(null), act = useDo(id), say = useUndoable();
  const send = () => { if (link.trim()) act.mutate({ act: 'link', body: { link: link.trim(), anyway: !!odd }, done: (a) => { const { doubt } = a as LinkAnswer; if (doubt) return setOdd(doubt); router.back(); say('movo uses your link', id); } }); };
  if (odd) return (
    <Sheet title="Is this the right one?" ok="Take it anyway" busy={act.isPending} onOk={send}>
      <Lead>{`movo opened your link, and something about it doesn't fit ${title}.`}</Lead>
      {(problem(act.error, 'link') ?? problem(act.error)) && <Note tone="fail" title={(problem(act.error, 'link') ?? problem(act.error))!} />}
      <Group><Box style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 3 }}><T kind="strong">{row(odd)}</T><T kind="small" tone="label2">{facts(odd)}</T>{odd.whyNot.map((w) => <Mark key={w} icon="close" tone="need">{w}</Mark>)}<Path>{odd.name}</Path></Box></Group>
      <Button wide onPress={() => { act.reset(); setOdd(null); }}>Use another link</Button>
    </Sheet>
  );
  return (
    <Sheet title="Use a link" ok="Get it" busy={act.isPending} off={!link.trim()} onOk={send}>
      <Lead>{`For a release you found yourself. movo downloads it, checks that it's ${title}, and files it like any other.`}</Lead>
      {problem(act.error) && <Note tone="fail" title={problem(act.error)!} />}
      <Steps steps={[
        { title: 'Open the page of the release', text: 'On the site where you found it.' },
        { title: 'Copy its link', text: 'The magnet link, or the link of the download button. That one ends in .torrent or .nzb.' },
        { title: 'Paste it here', inside: <Field label="Link" value={link} onChange={setLink} hint="magnet:?xt=…" error={problem(act.error, 'link')} go="go" onGo={send} /> },
      ]} />
    </Sheet>
  );
}

const FEW = 60;

export function FileSheet({ p, id }: Of) {
  const router = useRouter(), files = useLoose(id), [path, setPath] = useState<string>(), [q, setQ] = useState(''), act = useDo(id), say = useUndoable(), all = files.data ?? [], now = path ?? all.find((f) => f.fits)?.path;
  const found = all.filter((f) => f.name.toLowerCase().includes(q.trim().toLowerCase())), dirs = [...new Set(all.map((f) => f.path.slice(0, -f.name.length - 1)))], wrong = problem(act.error, 'path') ?? problem(act.error);
  const send = () => act.mutate({ act: 'file', body: { path: now }, done: () => { router.back(); say('movo files the one you have', id); } }, { onError: () => void files.refetch() });
  return (
    <Sheet title="Use a file you have" ok={all.length ? 'Use it' : undefined} busy={act.isPending} off={!now} onOk={send}>
      <Lead>{`Nothing is downloaded. movo names the file, puts it in the library and tells ${list(p.request.by.map((x) => x.name)) || 'nobody'}.`}</Lead>
      {/* With an empty list the page below says the same */}
      {wrong && !(act.error instanceof ApiProblem && act.error.code === 'client' && !all.length) && <Note tone="fail" title={wrong} />}
      <Load of={files}>
        {() => all.length ? (
          <>
            {all.length > 12 && <Field label="Find a file" value={q} onChange={setQ} hint="Part of its name" />}
            <Group>{found.slice(0, FEW).map((f) => <Row key={f.path} title={f.name} chosen={f.path === now} sub={`${gb(f.size)}. ${f.fits ? 'The name fits' : "The name doesn't fit"}`} onPress={() => setPath(f.path)} />)}</Group>
            <T kind="small" tone="label2" style={{ marginHorizontal: 4 }}>{`${found.length > FEW ? `The first ${FEW} of ${found.length}. Type part of the name to find another. ` : !found.length ? 'No file has this in its name. ' : ''}These are in ${list(dirs)} and belong to no request.`}</T>
          </>
        ) : (
          // It can also mean that nobody knows right now, so it doesn't say that there are none
          <Empty icon="folder" title="movo sees no file it can use" action={<Button icon="refresh" busy={files.isFetching} onPress={() => void files.refetch()}>Look again</Button>}>It looks in the folder for finished downloads, and only takes what is complete and belongs to no request. The download app has to answer first, so movo can tell what is complete.</Empty>
        )}
      </Load>
    </Sheet>
  );
}

// ---------- A question ----------

export function AskBack({ p, id }: Of) {
  const router = useRouter(), questions = p.questions, name = p.request.by[0]?.name ?? '', [kind, setKind] = useState(questions[0]?.kind), act = useDo(id);
  return (
    <Sheet title={`Ask ${name}`} ok="Send" busy={act.isPending} off={!kind} onOk={() => act.mutate({ act: 'ask', body: { kind }, done: () => { router.back(); toast(`${short(name)} gets the question`, undefined, 'mail'); } })}>
      <Lead>They get a message and answer yes or no. A yes changes the request by itself.</Lead>
      {problem(act.error) && <Note tone="fail" title={problem(act.error)!} />}
      <Group>{questions.map((q) => <Row key={q.kind} title={q.text} chosen={q.kind === kind} onPress={() => setKind(q.kind)} />)}</Group>
    </Sheet>
  );
}
