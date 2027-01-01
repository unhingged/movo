import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { problem } from '../../api/client';
import type { LockedFolder, SubtitleSettings } from '../../api/types';
import { ago, Button, Code, Group, here, list, Load, many, Note, Page, Row } from '../../kit';
import { useSaveSettings, useSettings, useSettingsCall, waiting } from './api';
import { Languages } from './Languages';
import Locked from './Locked';
import { Credit, Still, Switch } from './pieces';
import { SignIn } from './SignIn';
import { Site } from './Site';
import { AGAIN, goesOn, inOrder, lower, SERVICE, since, usedUp } from './words';



export default function Settings() {
  return <Page title="Subtitles"><Load of={useSettings()}>{(s) => <Body of={s} />}</Load></Page>;
}

const spoken = (s: SubtitleSettings) => list(s.home.map((c) => inOrder(s.all).find((l) => l.code === c)?.name ?? c));
const about = (c: NonNullable<SubtitleSettings['last']>) => `${c.title.name}${c.episode ? `, episode ${c.episode}` : ''}`;

function Body({ of: s }: { of: SubtitleSettings }) {
  const [at, set] = useSearchParams(), again = s.service !== 'off' && at.has(AGAIN) && !(s.keyRefused && s.keyFixed), sign = (on: boolean) => set(on ? { [AGAIN]: '1' } : {}, { replace: true });
  if (s.service !== 'off' && !again) return <Set of={s} onAgain={() => sign(true)} />;
  return (
    <>
      {!again && (
        <div className="sb-intro">
          <Still id="m-354912" kind="movie" lang="hu" line={{ at: 0, text: 'Ő is eljött? Még a hegedűjét is elhozta.' }} />
          <div><h2>Subtitles, by themselves</h2><p>When a film arrives, movo finds {spoken(s)} subtitles made for exactly that copy, and puts them next to it.</p><p>Without this, there is only what comes with a film. That works as before.</p></div>
        </div>
      )}
      <SignIn key={String(again)} of={s} again={again} onDone={() => sign(false)} />
      {again ? <div className="acts sb-acts sb-later"><Button onClick={() => sign(false)}>Not now</Button></div> : <Credit of={s.credit} />}
    </>
  );
}

/** What can be set. What is missing is in the library, and what happened has a page of its own. */
function Set({ of: s, onAgain }: { of: SubtitleSettings; onAgain: () => void }) {
  const [open, setOpen] = useState<'languages' | 'site' | LockedFolder>(), save = useSaveSettings(), close = () => setOpen(undefined), some = s.readers.map((r) => r.person.name), quiet = s.service === 'fine' && !s.locked.length;
  const later = s.oldCount > 0 && (!s.old || s.sweep);
  return (
    <>
      <Trouble of={s} onAgain={onAgain} onFolder={setOpen} />
      {problem(save.error) && <Note tone="fail" title={problem(save.error)} />}
      {s.sweep && <div className="sb-sweep" role="status"><p><b>Looking through what you have</b><span>{s.sweep.done} of {s.sweep.of}</span></p><span className="ad-meter"><i style={{ width: `${Math.round((s.sweep.done / Math.max(1, s.sweep.of)) * 100)}%` }} /></span></div>}
      <Group>
        <Row icon="globe" title="Languages" sub={`${spoken(s)} for everything${some.length ? `. ${list(some)} ${some.length > 1 ? 'read' : 'reads'} something else` : ''}`} onClick={() => setOpen('languages')} />
        <Row icon="link" tone={s.service === 'refused' ? 'need' : undefined} title={SERVICE} sub={s.service === 'away' ? "Doesn't answer" : s.service === 'refused' ? (s.keyRefused ? "Doesn't accept the key" : "Doesn't let movo in") : `${s.used} of ${s.most} used today`} onClick={() => setOpen('site')} />
      </Group>
      <Group head="How it's going" k="going">
        {s.waiting ? <Row k="sb-wait" icon="library" title={`${waiting(s.waiting)} for subtitles`} sub={quiet ? 'See them in the library. movo looks for them by itself' : 'See them in the library'} to="/library?subtitles=missing" />
          : later ? <Row k="sb-wait" icon="check" tone="ready" title="Nothing is waiting" sub="movo leaves the titles from before alone" />
          : <Row k="sb-wait" icon="check" tone="ready" title="Nothing is missing" sub={`Every title has ${spoken(s)} subtitles, or speaks the language`} />}
        {later && <Switch title={`Also for the ${many(s.oldCount, 'title')} without any`} sub={`${s.oldCount === 1 ? 'It was' : 'They were'} here before movo looked for subtitles`} on={s.old} onChange={(old) => save.mutate({ old })} />}
        {s.last && <Row k="sb-past" icon="list" title="What happened" sub={s.last.undone ? 'Everything was taken back' : `${about(s.last)}, ${lower(ago(s.last.at))}`} to="/settings/subtitles/history" />}
      </Group>
      <Credit of={s.credit} />
      {open === 'languages' ? <Languages of={s} onClose={close} /> : open === 'site' ? <Site of={s} onAgain={() => { close(); onAgain(); }} onClose={close} /> : open && <Locked of={open} onClose={close} />}
    </>
  );
}

function Trouble({ of: s, onAgain, onFolder }: { of: SubtitleSettings; onAgain: () => void; onFolder: (f: LockedFolder) => void }) {
  const check = useSettingsCall('POST', '/site/check', (now) => here(now.service === 'away' ? 'Still no answer. movo keeps trying' : now.service === 'refused' ? `${SERVICE} ${now.keyRefused ? "doesn't accept the key" : "doesn't let movo in"}` : `${SERVICE} answers again`, now.service === 'away' || now.service === 'refused' ? 'need' : 'ready')), from = s.since ? `Since ${since(s.since)}. ` : '';
  return (
    <>
      {s.service === 'refused' && s.keyRefused && <Note tone="need" title={`${SERVICE} doesn't accept the key`} actions={!s.keyFixed && <Button main onClick={onAgain}>Change the key</Button>}>{from}{s.keyFixed ? 'The key was given when movo was started, so it can only be changed there.' : 'movo needs another one from their page.'} {waiting(s.waiting)} until then.</Note>}
      {s.service === 'refused' && !s.keyRefused && <Note tone="need" title={`${SERVICE} doesn't let movo in`} actions={<Button main onClick={onAgain}>Sign in again</Button>}>{from}The password was probably changed there. {waiting(s.waiting)} until you sign in again.</Note>}
      {s.service === 'away' && <Note tone="run" title={`${SERVICE} doesn't answer`} actions={<Button busy={check.isPending} onClick={() => check.mutate()}>{check.isPending ? 'Trying' : 'Try now'}</Button>}>{from}movo tries again every half hour, and nothing is lost.{problem(check.error) && ` ${problem(check.error)}`}</Note>}
      {s.service === 'usedUp' && <Note tone="run" title={usedUp(s)}>{`${goesOn(s.goesOnAt, true)}. What somebody asked for comes first.`}</Note>}
      {s.locked.map((f) => <Note key={f.path} tone="need" title="movo can't save next to your films" actions={<Button main onClick={() => onFolder(f)}>See how to fix it</Button>}>It may look in <Code>{f.path}</Code>, but not write. {many(f.titles, 'title')} {f.titles === 1 ? 'has' : 'have'} subtitles waiting.</Note>)}
    </>
  );
}
