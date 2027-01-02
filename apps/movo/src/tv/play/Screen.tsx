import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeOut } from 'react-native-reanimated';
import { ApiProblem, runs, useMe } from '@/api/client';
import type { PlayEven } from '@/api/types';
import { useAskFor } from '@/api/requests';
import { failed, say } from '@/kit';
import { useSayInPlayer } from '@/kit/sayat';
import { useCalm } from '@/look';
import { list } from '@/look/text';
import { Player, tell, usePlayer, useWordSize, type Speed, type What, type WordSize } from '@/player';
import { useTitle } from '../api';
import { pt } from '../stage/pt';
import { ends } from '../words';
import { Art, wideOf } from '../stage/Art';
import { useLeaves } from './comes';
import { Couch, MENUS, type Film, type Hands } from './couch';
import { useDress, type Dress } from './dress';
import { Gone, Ok, Spin, Spot } from './kit';
import { Info } from './Info';
import { Line } from './Line';
import { Low } from './Low';
import { GOES, Menu } from './Menu';
import { Later, Next, useWaits } from './Next';
import { stop } from './now';
import { useRemote } from './remote';
import { Rest } from './Rest';
import { toSeries } from './series';
import { Row, useShelf } from './Shelf';
import { soundOf, speedOf, spotsOf, subsOf } from './panel';
import { Skip } from './Skip';
import { Strip } from './Strip';
import { Subs } from './Subs';
import { Jump, Now } from './Tell';
import { trace } from './trace';
import { room, SIDE } from './where';
import { Wrong } from './Wrong';

const IDLE: Hands = { say() {}, play() {}, pause() {}, seek() {}, lend() {}, skip() {}, next() {}, ask() {}, close() {}, series: () => false, choose: () => false };

/**
 * The player of the TV, as prototype/player.html shows it. couch.ts knows what every key does and what is chosen, this hands it what the player says and draws what comes out.
 * Each case has a file of its own: Low (title, bar and everything around it), Line (the bar), Tools and Menu (speed, sound, subtitles), Words (below the bar), Info, Shelf (episodes, chapters),
 * Strip (holding left or right), Skip, Next, Rest, Wrong, Tell, Subs. Pane is what all of it is made of, and where.ts has every place and size.
 */
export function PlayScreen({ first, leaves }: { first: What; /** It has been closed and only fades away: the keys belong to the page again */ leaves?: boolean }) {
  const { playing: p, player } = usePlayer(first), calm = useCalm(), [, draw] = useReducer((n: number) => n + 1, 0), [what, setWhat] = useState(first), keeps = useRef(first.from == null), me = useMe().data?.person;
  const [couch] = useState(() => new Couch(IDLE, draw)), [size, setSize] = useWordSize(), [dress, setDress] = useDress(), [all, setAll] = useState(false), late = useLate(p.state === 'waiting'), title = useTitle(what.titleId).data, ask = useAskFor();
  const f = p.film, name = f?.name ?? title?.name ?? '', shelf = useShelf(f, p.at), waits = useWaits(f, ask.isPending || ask.isSuccess), told = p.wrong && tell(p.wrong, { name, at: p.at, runs: runs(me), who: list(title?.owners ?? []), smaller: p.smaller !== null });
  // While movo begins it anew there is no film for a moment. The bar fades away as it was, and doesn't jump to its beginning
  const long = useRef(0); if (p.length) long.current = p.length;
  const parts = !f || !couch.menu ? null : couch.menu === 'subs' ? subsOf(f, p, { size, dress, all }) : couch.menu === 'sound' ? soundOf(f) : speedOf(f, p);

  const open = (to: What) => { keeps.current = to.from == null; ask.reset(); setAll(false); setWhat(to); p.open(to); couch.begin(); };
  const next = () => { if (f?.next) open({ titleId: f.titleId, season: f.next.season, episode: f.next.episode, from: null }); };
  const wants = (season: number, episode?: number) => ask.mutate({ ask: { titleId: what.titleId, seasons: episode === undefined ? [season] : null, episodes: episode === undefined ? null : [{ season, number: episode }], qualityId: null }, done: () => {} }, { onError: (e) => failed(e instanceof ApiProblem ? e.message : "That didn't work") });
  const mends = { again: p.again, wait: p.wait, leave: stop, smaller: () => { if (p.smaller) p.setMost(p.smaller); } };
  const hands: Hands = {
    say: (text, sign) => say({ text, sign }), play: p.play, pause: p.pause, seek: p.jump, lend: p.lend, next, close: stop, series: () => toSeries(what.titleId), skip: () => { if (f?.intro) p.jump(f.intro.to); }, ask: () => { if (waits) wants(waits.season, waits.whole ? undefined : waits.number); },
    choose: (id) => {
      const i = id.indexOf(':'), kind = i < 0 ? id : id.slice(0, i), to = id.slice(i + 1);
      switch (kind) {
        case 'main': if (told) mends[told.main.does](); return false;
        case 'second': if (told?.second) mends[told.second.does](); return false;
        case 'ep': if (Number(to) !== f?.episode) open({ titleId: what.titleId, season: f?.season ?? what.season, episode: Number(to), from: null }); return false;
        case 'part': p.jump(Number(to)); return true;
        case 'later': if (shelf?.later) wants(shelf.later.season); return false;
        case 'sub': if (to !== (p.subtitle?.id ?? '')) p.setSubtitle(to || null); return false;
        case 'find': p.find(to); return false;
        case 'finds': setAll(true); return false;
        case 'size': setSize(to as WordSize); return false;
        case 'dress': setDress(to as Dress); return false;
        case 'move': p.setMove(Math.max(-10, Math.min(10, p.move + Number(to) / 2))); return false;
        case 'sound': if (!f?.sounds.find((s) => s.id === to)?.on) p.setSound(to); return false;
        case 'even': p.setEven(to as PlayEven); return false;
        case 'rate': p.setSpeed(Number(to) as Speed); return false;
        case 'most': if (Number(to) === p.most) return false; p.setMost(Number(to)); return true;
        default: return false;
      }
    },
  };
  const film: Film = {
    at: p.at, length: p.length, runs: p.state !== 'paused', waits: p.state === 'starting' || late, ended: p.state === 'ended', wrong: told ? (told.second ? 2 : 1) : 0, intro: p.intro, credits: p.credits, next: !!f?.next, later: waits ? { ask: waits.mayAsk } : null,
    words: !!p.subtitle, help: p.lends, series: f?.episode != null, shelf: shelf?.spots ?? null, menu: parts && spotsOf(parts),
  };
  const c = couch.see(film, hands), id = f?.id;
  useRemote(couch, { runs: () => p.state !== 'paused', next, close: stop }, !leaves);
  useEffect(() => { couch.begin(); const t = setInterval(() => couch.beat(), 1000); return () => { clearInterval(t); couch.halt(); }; }, [couch]);
  // Said once for each film, and not again when movo has to begin it anew
  useEffect(() => { if (!f || !keeps.current) return; keeps.current = false; if (f.from > 0.5) say({ text: 'From where you stopped', sign: 'clock' }); }, [id]);
  useEffect(() => { if (p.note) failed(p.note); }, [p.note]);
  // The small message stands at the top as long as the film is there, and never over words that say what is wrong
  useSayInPlayer({ y: leaves ? null : pt(40), side: 0, plays: !!f && !told, dark: true });

  useEffect(() => trace(`${p.state === 'failed' ? p.wrong?.kind : film.runs ? 'runs' : 'paused'} ${Math.round(p.at)}s ui=${c.ui ? 'on' : 'off'} panel=${c.panel || '-'}${c.run ? ` STRIP${c.run.hold ? ` hold ${c.run.step}` : ''} ${Math.round(c.run.at)}` : ''}${c.rest ? ' REST' : ''}${c.card ? ` ${c.card}${c.stays ? ' stays' : ''}` : ''}${c.lends ? ' lent' : ''} [${c.on ?? '-'}]`));

  // A film that never came leaves nothing behind what went wrong. Then its own picture is there
  const [came, comes] = useState(false), begun = useRef<number | null>(null);
  useEffect(() => { if (!f || p.state === 'starting' || p.state === 'failed') return; if (begun.current === null) begun.current = p.at; else if (p.at !== begun.current) comes(true); }, [f, p.state, p.at]);
  const menu = c.menu, eps = c.panel === 'eps', card = c.card, over = !!told, at = c.run?.at ?? p.at, part = f?.episode != null ? `Season ${f.season}, episode ${f.episode}.${f.episodeName ? ` ${f.episodeName}` : ''}` : undefined, short = f?.episode != null ? [`S${f.season} E${f.episode}`, f.episodeName].filter(Boolean).join(' · ') : undefined;
  // While the large title is there, nothing that is chosen can be seen. Then the film itself has the focus, or OK would reach nobody
  const on = c.rest ? null : c.on;
  const space = room({ ui: c.ui, low: c.low, skip: c.skip, menu: menu && MENUS.indexOf(menu), card: !!card });
  const chapter = useMemo(() => f?.chapters.filter((x) => x.at <= at).at(-1)?.name ?? '', [f, at]), marks = useMemo(() => f?.chapters.map((x) => x.at).filter((x) => x > 0) ?? [], [f?.chapters]);
  // What has gone fades away first, as it was
  const alone = !c.run && !c.rest, open_ = useLeaves(menu && parts ? { which: menu, parts } : null, GOES + 20), skips = useLeaves(c.skip && alone ? true : null, 240), next_ = useLeaves(card === 'next' && f && alone && (c.ui || !c.stays) ? { film: f, left: c.left, stays: c.stays } : null, 180), later = useLeaves(card === 'later' && waits && alone ? waits : null, 180);
  const words = [{ id: 'w:info', name: 'Info' }, ...(shelf ? [{ id: 'w:eps', name: shelf.kind }] : []), ...(f?.next ? [{ id: 'w:next', name: 'Next episode' }] : [])];
  return (
    <Ok value={() => couch.key('ok')}>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        {/* A screen reader would stop at every line of the subtitles, and then no longer find back to the bar */}
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}><Player playing={p} player={player} quiet /></View>
        {(over ? !came : !f) && <Animated.View exiting={calm ? undefined : FadeOut.duration(400)} style={StyleSheet.absoluteFill}><View style={[StyleSheet.absoluteFill, { opacity: over ? 1 : 0.4 }]}><Art id={what.titleId} paths={title?.hasBackdrop ? [wideOf(what.titleId, true)] : []} /></View></Animated.View>}
        <Dim much={c.rest ? 0.62 : c.run ? 0.4 : 0} />
        <Rest seen={c.rest} id={what.titleId} title={name} lettering={title?.hasLettering ?? false} part={part} about={title?.overview ?? ''} at={p.at} />
        <Low seen={c.ui && !c.rest && !over && !!f} open={c.low && !over} runs={!!c.run} title={name} part={short} aloud={part} ends={p.length ? `Ends at ${ends((p.length - p.at) / p.speed)}` : undefined} on={on} menu={menu} words={words} word={c.low ? `w:${c.panel}` : null}
          bar={<Line on={on === 'bar'} runs={!!c.run} at={at} length={p.length || long.current} ahead={p.ahead} marks={marks} />} strip={<Strip run={c.run} at={p.at} length={p.length} strip={f?.strip ?? null} chapter={chapter} />} below={f && <>{shelf && <Row key={f.id} shelf={shelf} film={f} open={eps && !over} on={on} />}<Info open={c.panel === 'info' && !over} on={on} id={what.titleId} name={f.episode != null ? f.episodeName || `Episode ${f.episode}` : name} title={title} length={p.length} episode={f.episode != null ? { season: f.season!, number: f.episode } : undefined} /></>} />
        {/* Over the dark behind the title, or the words turn grey with it */}
        <Subs cues={p.cues} size={size} dress={dress} room={space} seen={!c.run && !c.rest && !over && !p.small} sample={menu === 'subs' && p.subtitle ? 'This is how they look.' : undefined} />
        {(p.state === 'starting' || late) && !c.run && <Wait />}
        {skips && !over && <Gone value={skips.leaves}><Skip on={on === 'skip'} up={c.ui} leaves={skips.leaves} /></Gone>}
        {next_ && !over && <Gone value={next_.leaves}><Next {...next_.it} on={on} up={c.ui} leaves={next_.leaves} /></Gone>}
        {later && !over && <Gone value={later.leaves}><Later waits={later.it} on={on} up={c.ui} leaves={later.leaves} /></Gone>}
        {open_ && !over && <Gone key={open_.it.which} value={open_.leaves}><Menu {...open_.it} on={on} leaves={open_.leaves} /></Gone>}
        {!c.run && <Jump jump={c.jump} />}
        <Now sign={c.sign} />
        {told && <Wrong told={told} on={on} />}
        {/* While nothing is chosen the film itself has the focus, so that OK pauses it */}
        {on === null && <Spot on label={`${name}${part ? `. ${part}` : ''}, ${p.state === 'paused' ? 'paused' : 'playing'}`} style={[StyleSheet.absoluteFill, { zIndex: 9 }]} />}
      </View>
    </Ok>
  );
}

function Dim({ much }: { much: number }) {
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: much, transitionProperty: 'opacity', transitionDuration: 400 } as object]} />;
}
const Wait = () => <View pointerEvents="none" accessible accessibilityLabel="Loading" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><Soon><Spin size={60} bold={5} /></Soon></View>;
/** Only when it takes longer than a moment, so a jump doesn't flicker. */
function Soon({ children }: { children: React.ReactNode }) { const on = useLate(true); return on ? children : null; }
function useLate(is: boolean) {
  const [on, setOn] = useState(false);
  useEffect(() => { if (!is) { setOn(false); return; } const t = setTimeout(() => setOn(true), 400); return () => clearTimeout(t); }, [is]);
  return is && on;
}
