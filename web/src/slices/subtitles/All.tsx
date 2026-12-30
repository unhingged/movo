import type { SubtitlePiece, TitleLanguage, TitleSubtitles } from '../../api/types';
import { Group, Icon, list, many, Row, Tag } from '../../kit';
import { useMine } from './api';
import { Badge } from './pieces';
import { useOpenWindow } from './window';
import { got, names, state, type Seen } from './words';

const mark = (p: SubtitlePiece) => (p.state === 'wrong' ? 'gap bad' : p.state === 'looking' ? 'way' : got(p) ? 'here' : 'gap');

/** Every language of a film or a series. The line under "Ready to watch" opens it. */
export function All({ of: t, seen: s }: { of: TitleSubtitles; seen: Seen }) {
  const mine = useMine().data, open = useOpenWindow(), ser = t.kind === 'series';
  return (
    <Group k="subs" className="sb-sec" foot={`${mine && !mine.same ? `You read ${names(s.view.mine)}.` : `movo gets ${names(s.view.home)} for everybody here.`} You switch them on and off while you watch.`}>
      {t.languages.map((l) => (ser ? <Many key={l.language.code} of={l} seen={s} /> : <One key={l.language.code} of={l} seen={s} />))}
      {!s.viewer && <Row icon="plus" title={s.admin && !ser ? 'Another language, or a file of your own' : 'Another language'} onClick={() => open({ on: 'add' })} />}
    </Group>
  );
}

function One({ of: { language: l, pieces }, seen }: { of: TitleLanguage; seen: Seen }) {
  const open = useOpenWindow(), s = state(pieces[0]!, l.name, seen);
  return <Row className="sb-row" k={`sb-${l.name}`} img={<Badge code={l.code} tone={s.tone} />} title={l.name} sub={s.sub} trail={<Tag tone={s.tone} icon={s.icon}>{s.word}</Tag>} chevron onClick={() => open({ on: 'one', lang: l.code })} />;
}

function Many({ of: { language: l, pieces }, seen }: { of: TitleLanguage; seen: Seen }) {
  const open = useOpenWindow(), here = pieces.filter(got).length, gone = pieces.length - here, off = pieces.filter((p) => p.state === 'wrong').length, busy = pieces.some((p) => p.state === 'looking');
  if (!here && pieces.every((p) => p.state === 'notNeeded')) { const s = state(pieces[0]!, l.name, seen); return <Row className="sb-row" k={`sb-${l.name}`} img={<Badge code={l.code} />} title={l.name} sub={s.sub} trail={<Tag tone={s.tone} icon={s.icon}>{s.word}</Tag>} />; }
  return (
    <button type="button" className="row sb-row" data-k={`sb-${l.name}`} onClick={() => open({ on: 'eps', lang: l.code })}>
      <Badge code={l.code} tone={off ? 'need' : gone ? undefined : 'ready'} />
      <span className="body"><b>{l.name}</b><small>{gone ? `${here} of ${many(pieces.length, 'episode')}` : `All ${many(pieces.length, 'episode')}`}</small><span className={`ti-ticks ${pieces.length > 24 ? 'many' : ''}`} aria-hidden="true">{pieces.map((p, i) => <i key={i} className={mark(p)} style={{ '--i': Math.min(i, 24), '--p': '50%' } as React.CSSProperties} />)}</span></span>
      <span className="trail">{busy ? <Tag tone="run" icon="search">Looking</Tag> : off ? <Tag tone="need" icon="warn">{`${off} out of step`}</Tag> : gone ? <Tag tone="off" icon="clock">{`${gone} missing`}</Tag> : <Tag tone="ready" icon="check">All here</Tag>}</span>
      <Icon name="next" />
    </button>
  );
}

export function Others({ of: t }: { of: TitleSubtitles }) {
  const open = useOpenWindow();
  return <Group k="others"><Row icon="captions" title={`All subtitles of this ${t.kind === 'series' ? 'series' : 'film'}`} sub={list(t.languages.filter((l) => l.pieces.some(got)).map((l) => l.language.name)) || 'None yet'} onClick={() => open({ on: 'all' })} /></Group>;
}
