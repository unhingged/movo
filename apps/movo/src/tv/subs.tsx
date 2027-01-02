import { View } from 'react-native';
import { problem, runs, usePerson } from '@/api/client';
import { useLookNow, useSubs, useTell, useTitleSubs, type Spot as At } from '@/api/subs';
import type { SubtitlePiece, TitleLanguage, TitleSubtitles } from '@/api/types';
import { ago, many } from '@/look';
import { day, film, fits, got, lower, SERVICE, state, WAY, when, type Seen } from '@/phone/find/subs/words';
import { Group, Pill, Row } from './stage/lists';
import { B } from './stage/B';
import { Note } from './stage/Note';
import { pt } from './stage/pt';
import { openSheet, Sheet } from './stage/Sheet';
import type { SignName } from './stage/Sign';
import { W } from './stage/W';

/* The subtitles of a film or a series on the TV: what there is, and looking for more. What needs a file, letters or an ear is done on the phone. */

/** all: every language. one: a language of a film. eps: a language of a series, by episode. */
export const openSubs = (id: string, to: { on: string; lang?: string } = { on: 'all' }) => void openSheet(() => <Subs id={id} on={to.on === 'eps' ? 'eps' : to.on === 'all' ? 'all' : 'one'} lang={to.lang} />);
const PHONE = 'Something wrong with them? Put it right on the phone or in a browser.';

function Subs({ id, on, lang, spot = null }: { id: string; on: 'all' | 'one' | 'eps'; lang?: string; spot?: At | null }) {
  const me = usePerson(), view = useSubs().data, q = useTitleSubs(id), t = q.data, l = t?.languages.find((x) => x.language.code === lang), seen: Seen | null = view && t ? { view, kind: t.kind, admin: runs(me), viewer: me.role === 'viewer' } : null;
  if (!t || !seen) return <Sheet title="Subtitles" close="Done" reads>{q.error ? <Note tone="fail" title={problem(q.error) ?? "movo doesn't answer"} /> : <View style={{ height: pt(120) }} />}</Sheet>;
  if (on === 'all' || !l) return <All of={t} seen={seen} />;
  return on === 'eps' ? <Episodes of={t} lang={l} seen={seen} /> : <One of={t} lang={l} seen={seen} spot={spot} />;
}

function All({ of: t, seen: s }: { of: TitleSubtitles; seen: Seen }) {
  const series = t.kind === 'series';
  return (
    <Sheet title="Subtitles" close="Done" reads={!t.languages.length}>
      <Group foot="You switch them on and off while you watch.">
        {t.languages.map((l, i) => {
          const n = l.pieces.filter(got).length, no = l.pieces.length - n, off = l.pieces.filter((p) => p.state === 'wrong').length, busy = l.pieces.some((p) => p.state === 'looking'), x = state(l.pieces[0]!, l.language.name, s), idle = series && !n && l.pieces.every((p) => p.state === 'notNeeded');
          const trail = !series || idle ? <Pill tone={x.tone} icon={x.icon as SignName}>{x.word}</Pill> : busy ? <Pill tone="run" icon="search">Looking</Pill> : off ? <Pill tone="need" icon="warn">{`${off} out of step`}</Pill> : no ? <Pill icon="clock">{`${no} missing`}</Pill> : <Pill tone="ready" icon="check">All here</Pill>;
          return <Row key={l.language.code} first={!i} title={l.language.name} sub={!series || idle ? x.sub : no ? `${n} of ${many(l.pieces.length, 'episode')}` : `All ${many(l.pieces.length, 'episode')}`} trail={trail} onPress={() => openSubs(t.titleId, { on: series ? 'eps' : 'one', lang: l.language.code })} />;
        })}
      </Group>
    </Sheet>
  );
}

function Episodes({ of: t, lang: l, seen: s }: { of: TitleSubtitles; lang: TitleLanguage; seen: Seen }) {
  const look = useLookNow(t.titleId), v = s.view, all = [...new Set(l.pieces.map((p) => p.season))].filter((n): n is number => n != null), may = !s.viewer && v.service === 'fine' && v.left !== 0;
  return (
    <Sheet title={`${l.language.name} subtitles`} close="Done">
      {problem(look.error) && <Note tone="fail" title={problem(look.error)!} after={14} />}
      {all.map((n, k) => {
        const of = l.pieces.filter((p) => p.season === n), gone = of.filter((p) => !got(p) && p.state !== 'looking'), most = v.left == null ? gone.length : Math.min(gone.length, v.left);
        return (
          <Group key={n} head={n ? `Season ${n}` : 'Specials'} foot={k === all.length - 1 ? PHONE : undefined}>
            {may && most > 0 && <Row first={!k} icon="search" title={most === 1 ? 'Get it' : most === 2 && gone.length === 2 ? 'Get both' : `Get ${most}`} sub={`${many(gone.length, 'episode')} without`} chevron={false} onPress={() => { if (!look.isPending) look.mutate({ lang: l.language, season: n, episodes: gone.slice(0, most).map((p) => p.episode!) }); }} />}
            {of.map((p, i) => { const x = state(p, l.language.name, s), fine = got(p) && p.state !== 'wrong'; return <Row key={p.episode} first={!k && !i && !(may && most > 0)} title={`Episode ${p.episode}`} sub={fine ? undefined : x.sub} trail={<Pill tone={x.tone} icon={x.icon as SignName}>{x.word}</Pill>} onPress={() => openSheet(() => <Subs id={t.titleId} on="one" lang={l.language.code} spot={{ season: n, episode: p.episode! }} />)} />; })}
          </Group>
        );
      })}
    </Sheet>
  );
}

function One({ of: t, lang: l, seen: s, spot }: { of: TitleSubtitles; lang: TitleLanguage; seen: Seen; spot: At | null }) {
  const x = l.pieces.find((p) => (spot ? p.season === spot.season && p.episode === spot.episode : true)) ?? l.pieces[0]!, st = state(x, l.language.name, s), of = film(t.kind), tell = useTell(t.titleId, l.language.code), look = useLookNow(t.titleId), v = s.view, can = !s.viewer && v.service === 'fine' && v.left !== 0 && x.state !== 'notSaved' && x.state !== 'looking', wrong = problem(look.error) ?? problem(tell.error);
  const now = () => look.mutate({ lang: l.language, episodes: spot ? [spot.episode] : null, season: spot?.season ?? null }), title = `${l.language.name} subtitles`, where = spot && <W size={14.5} high={19} weight="500" tone="label2" style={{ marginHorizontal: pt(4), marginBottom: pt(14) }}>{`Episode ${spot.episode} of season ${spot.season}`}</W>;
  if (got(x)) return (
    <Sheet title={title} close="Done" reads>
      {where}
      <Group foot={s.viewer ? undefined : PHONE}>
        <Row title="Do they fit?" sub={fits(x, t.kind)} />
        <Row title="Where are they from?" sub={x.state === 'inside' ? `Inside the ${of}` : `${x.from ? WAY[x.from] : `Next to the ${of}`}${x.from === 'service' ? ` at ${SERVICE}` : ''}${x.at ? `, ${when(x.at)}` : ''}`} />
      </Group>
    </Sheet>
  );
  const busy = x.state === 'looking', tells = !busy && !s.viewer && x.state !== 'notNeeded';
  return (
    <Sheet title={title} close="Done" reads={!can && !tells}>
      {where}
      {wrong && <Note tone="fail" title={wrong} after={14} />}
      <Note tone={busy ? 'run' : st.tone} title={head(x, l.language.name, of)} actions={can && <B first icon="search" busy={look.isPending} onPress={now}>{x.state === 'notNeeded' ? 'Get them anyway' : x.state === 'noneYet' ? 'Look again now' : 'Look now'}</B>}>{busy ? `${st.sub}. You can close this. movo carries on.` : x.state === 'noneYet' ? `movo asked ${x.tries > 1 ? `${x.tries} times, the last time ${x.lastAt ? lower(ago(x.lastAt)) : 'today'}` : 'once'}. It looks again ${day(x.nextAt)}, and then every week.` : x.state === 'notNeeded' ? `So movo doesn't get ${l.language.name} subtitles for it. If somebody needs them anyway, get them here.` : `${st.sub}.`}</Note>
      {tells && <Group><Row first={!can} icon="bell" title="Tell me when they're here" toggle={l.told} onPress={() => tell.mutate(!l.told)} /></Group>}
    </Sheet>
  );
}
const head = (x: SubtitlePiece, name: string, of: string) => (x.state === 'looking' ? `Looking for ${name} subtitles` : x.state === 'notNeeded' ? `The ${of} speaks ${name}` : x.state === 'notSaved' ? 'Found, but not saved' : x.state === 'noneYet' ? `No good ${name} ones yet` : `No ${name} subtitles yet`);
