import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { api, problem } from '../../api/client';
import type { SubtitleDone, SubtitlePiece, TitleLanguage, TitleSubtitles } from '../../api/types';
import { ago, Button, Code, Group, Icon, Note, Row, Tag, Toggle, useToast } from '../../kit';
import { again, path, useDetail, useLook, useTell, useUndo, type Spot } from './api';
import { Others } from './All';
import { mark, replaced } from './follow';
import { Credit, End, Still, Ticked } from './pieces';
import { useOpenWindow } from './window';
import { AGAIN, day, film, fine, fits, goesOn, got, lower, SERVICE, state, usedUp, WAY, when, type Seen } from './words';

export interface OneProps { of: TitleSubtitles; lang: TitleLanguage; spot: Spot | null; piece: SubtitlePiece; seen: Seen }

/** One language of one film or episode: whether it fits, where it is from and what can be done, or why there is none. */
export function One(p: OneProps & { said?: { title: string; text: string } }) {
  const { piece: x } = p, [old] = useState(() => replaced(p.of.titleId, p.lang.language.code, x));
  if (x.state === 'looking') return <Looking {...p} />;
  if (got(x)) return <Here {...p} said={p.said ?? (old && old.was !== mark(x) ? { title: 'These are new', text: 'movo never takes the old ones for this again.' } : undefined)} />;
  return <Gone {...p} />;
}

function Looking({ of: t, piece: x }: OneProps) {
  const at = ['asking', 'comparing', 'saving'].indexOf(x.step ?? 'asking'), is = (i: number) => (i < at ? 'ok' : i === at ? 'run' : '');
  return <><Ticked of={[{ text: `Asking ${SERVICE}`, say: at > 0 && x.found ? `${x.found} found` : undefined, state: is(0) }, { text: 'Comparing them with this copy', state: is(1) }, { text: `Putting them next to the ${film(t.kind)}`, state: is(2) }]} /><End>You can close this. movo carries on.</End></>;
}

function Here({ of: t, lang: { language: l }, spot, piece: x, seen: s, said }: OneProps & { said?: { title: string; text: string } }) {
  const open = useOpenWindow(), toast = useToast(), { undo } = useUndo(), lines = useDetail(t.titleId, l.code, spot, x).data?.lines, [i, setI] = useState(0), of = film(t.kind), st = state(x, l.name, s), inside = x.state === 'inside', to = (on: 'wrong' | 'pick' | 'file') => () => open({ on, lang: l.code, spot }), words = !lines || lines.length > 0;
  const drop = useMutation({ mutationFn: () => api<SubtitleDone>('DELETE', path(t.titleId, l.code, '', spot)), onSuccess: async (d) => { open(null); await again(); toast(`The ${l.name} subtitles are gone`, undo(d.undo)); } });
  return (
    <>
      {said && <Note tone="ready" title={said.title}>{said.text}</Note>}
      {problem(drop.error) && <Note tone="fail" title={problem(drop.error)} />}
      {words && <Still id={t.titleId} at={spot} kind={t.kind} lang={l.code} line={lines?.[i % lines.length] ?? { at: 0, text: '' }} />}
      <div className="sb-under"><Tag tone={st.tone} icon={st.icon}>{st.word}</Tag>{words && <Button icon="refresh" disabled={(lines?.length ?? 0) < 2} onClick={() => setI(i + 1)}>Another line</Button>}</div>
      <Group>
        <Row title="Do they fit?" sub={fits(x, t.kind)} />
        <Row title="Where are they from?" sub={inside ? `Inside the ${of}` : `${x.from ? WAY[x.from] : `Next to the ${of}`}${x.from === 'service' ? ` at ${SERVICE}` : ''}${x.at ? `, ${when(x.at)}` : ''}`} />
        {s.admin && !inside && x.file && <Row title="The file" sub={<Code>{x.file}</Code>} />}
      </Group>
      {!s.viewer && (
        <Group>
          <Row icon="warn" title="Something is wrong with them" sub={inside ? `Not this ${of}, or a bad translation` : `Out of step, strange letters, or not this ${of}`} onClick={to('wrong')} />
          {s.admin && <Row icon="list" title="Choose others by hand" sub={`See what else there is in ${l.name}`} onClick={to('pick')} />}
          {s.admin && <Row icon="upload" title="Put in a file of your own" onClick={to('file')} />}
          {s.admin && !inside && <Row icon="trash" title="Remove them" sub={`The ${of} stays as it is`} chevron={false} onClick={() => drop.mutate()} />}
        </Group>
      )}
      {!spot && <Others of={t} />}
      {(x.from === 'service' || x.from === 'hand') && <Credit />}
    </>
  );
}

type Why = [tone: 'need' | undefined, title: string, text: ReactNode, act?: ReactNode];

function Gone({ of: t, lang: { language: l, told }, spot, piece: x, seen: s }: OneProps) {
  const open = useOpenWindow(), look = useLook(t), tell = useTell(t.titleId, l.code), of = film(t.kind), v = s.view, can = v.service === 'fine' && v.left !== 0, may = !s.viewer, saved = x.state === 'notSaved';
  const go = () => look.mutate({ lang: l, episodes: spot ? [spot.episode] : null, season: spot?.season ?? null }), wrong = problem(look.error) ?? problem(tell.error), sorry = wrong && <Note tone="fail" title={wrong} />;
  const other = v.home.find((h) => h.code !== l.code && fine(t.languages.find((y) => y.language.code === h.code)?.pieces.find((y) => y.season === x.season && y.episode === x.episode)));
  if (x.state === 'notNeeded') return <>{sorry}<Note title={`The ${of} speaks ${l.name}`}>So movo doesn't get {l.name} subtitles for it. If somebody needs them anyway, get them here.</Note>{may && can && <div className="acts sb-acts"><Button icon="search" busy={look.isPending} onClick={go}>Get them anyway</Button></div>}</>;

  const why = ((): Why => {
    switch (x.state) {
      case 'older': return [undefined, "movo doesn't get these by itself", may && can ? 'If you want them, it can look now.' : ''];
      case 'notSaved': return ['need', 'Found, but not saved', s.admin ? 'movo may look in this folder, but not write. The subtitles wait until it can.' : `movo can't write in this folder. ${v.boss} got a message and can fix it.`, s.admin && <Button onClick={() => open({ on: 'folder' })}>See how to fix it</Button>];
      case 'noneYet': return [undefined, `No good ${l.name} ones yet`, `movo asked ${x.tries > 1 ? `${x.tries} times, the last time ${x.lastAt ? lower(ago(x.lastAt)) : 'today'}` : 'once'}. ${x.passedOver ? `There ${x.passedOver === 1 ? "was 1, but it doesn't" : `were ${x.passedOver}, but they don't`} fit this ${of}. ` : ''}It looks again ${day(x.nextAt)}, and then every week.`];
      case 'off': return [undefined, 'movo has nowhere to look', s.admin ? `Connect ${SERVICE} once, and movo gets subtitles for everything by itself.` : `${v.boss} can connect ${SERVICE}. Until then there is only what comes with a film.`, s.admin && <Button to="/settings/subtitles">Set it up</Button>];
      case 'away': return [undefined, `${SERVICE} doesn't answer`, 'Nothing is lost. movo tries again every half hour and gets them then.'];
      case 'refused': if (v.keyRefused) return ['need', `${SERVICE} doesn't accept the key`, s.admin ? 'movo needs another one from their page.' : `${v.boss} got a message and has to change it.`, s.admin && <Button to={`/settings/subtitles?${AGAIN}=1`}>Change the key</Button>];
        return ['need', `${SERVICE} doesn't let movo in`, s.admin ? 'The password was probably changed there.' : `${v.boss} got a message and has to sign in again.`, s.admin && <Button to={`/settings/subtitles?${AGAIN}=1`}>Sign in again</Button>];
      case 'usedUp': return [undefined, usedUp(v), `${v.most ? `${SERVICE} gives this home ${v.most} a day. ` : ''}${goesOn(v.goesOnAt)}, and starts with what somebody asked for.`];
      default: return [undefined, `No ${l.name} subtitles yet`, `${state(x, l.name, s).sub}. If you can't wait, it can look now.`];
    }
  })();
  return (
    <>
      {sorry}
      <Note tone={why[0]} title={why[1]} actions={why[3] || undefined}>{why[2]}</Note>
      {other && <p className="soft sb-end sb-other"><Icon name="check" /><span>There are {other.name} ones, and they fit.</span></p>}
      {may && can && !saved && <div className="acts sb-acts"><Button main icon="search" busy={look.isPending} onClick={go}>{x.state === 'noneYet' ? 'Look again now' : 'Look now'}</Button></div>}
      {may && (
        <Group>
          <Row icon="bell" title="Tell me when they're here" trail={<Toggle label="Tell me when they're here" on={told} onChange={(on) => tell.mutate(on)} />} />
          {s.admin && can && <Row icon="list" title="Choose by hand" sub="See everything there is, also what movo passed over" onClick={() => open({ on: 'pick', lang: l.code, spot })} />}
          {s.admin && <Row icon="upload" title="Put in a file of your own" sub="If you have subtitles from somewhere else" onClick={() => open({ on: 'file', lang: l.code, spot })} />}
        </Group>
      )}
      {!spot && <Others of={t} />}
    </>
  );
}
