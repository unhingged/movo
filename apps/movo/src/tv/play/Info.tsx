import { useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import type { TitleView } from '@/api/types';
import { age, score } from '@/phone/find/words';
import { useSeason } from '../api';
import { Art, stillOf, wideOf } from '../stage/Art';
import { pt } from '../stage/pt';
import { Title, W } from '../stage/W';
import { Btn, INK, useMoves } from './kit';
import { Pane } from './Pane';
import { INFO, OPENS, SIDE } from './where';

const long = (s: number) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const row = (x: { middle: number; line: number }) => ({ position: 'absolute', left: 0, right: 0, top: pt(x.middle - x.line / 2) }) as const;

/**
 * What this is, in a panel under its word: a picture, the name and a few lines about it, and at the foot its genre, how long it runs and for whom. What others think of it stands behind that, where
 * nothing else is. A number is never made into another one. At the right the way back to the beginning, and under it, for an episode, the way to its series. An episode says what happens in it, and a film what it is about.
 * more: with larger text the button gets wider, to the left, and the words end earlier.
 */
export function Info({ open, on, id, name, title: t, length, episode }: { open: boolean; on: string | null; id: string; /** Of the film, or of the episode */ name: string; title: TitleView | undefined; length: number; episode?: { season: number; number: number } }) {
  const moves = useMoves(), more = Math.min(0.3, Math.max(0, useWindowDimensions().fontScale - 1)) * 90, known = useSeason(id, episode?.season ?? 0, !!episode).data?.find((e) => e.number === episode?.number), about = known?.overview || t?.overview, printed = t?.age && age(t.age);
  const facts = [t?.genres.slice(0, 2).join(', '), episode ? `S${episode.season} E${episode.number}` : t?.year && String(t.year), length > 0 && long(length), printed && printed[0]].filter((x): x is string => !!x), scores = (t?.scores ?? []).filter((s) => s.from !== 'tmdb' || t!.scores.length === 1).slice(0, 3).map(score);
  return (
    <View accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'} style={{ position: 'absolute', left: pt(SIDE), right: pt(SIDE), top: pt(OPENS.from), height: pt(OPENS.panel) }}>
      <Pane thick round={OPENS.round} seen={open} />
      <Animated.View style={[{ flex: 1, opacity: open ? 1 : 0 }, moves({ opacity: [220, 'ease'] })]}>
        <View style={{ position: 'absolute', left: pt(INFO.picture.left), top: pt(INFO.picture.top), width: pt(INFO.picture.wide), height: pt(INFO.picture.high), borderRadius: pt(INFO.picture.round), overflow: 'hidden' }}><Art id={id} paths={[...(episode ? [stillOf(id, episode.season, episode.number)] : []), wideOf(id)]} /></View>
        <View style={{ position: 'absolute', left: pt(INFO.left), right: pt(INFO.right + more), top: 0, bottom: 0 }}>
          <Title size={INFO.title.size} high={INFO.title.line} tight={-0.02} numberOfLines={1} style={{ ...row(INFO.title), fontFamily: 'MovoSans-Bold' }}>{name}</Title>
          {!!t && <W size={INFO.text.size} high={INFO.text.line} weight="500" numberOfLines={INFO.text.lines} style={{ ...row(INFO.text), color: INK.soft }}>{about || 'The movie database has no description yet.'}</W>}
        </View>
        {/* Beside the second button there is less room. What somebody thinks of it is either there as a whole or not at all: what has no room goes into a second line, and that isn't seen */}
        <View style={{ ...row(INFO.facts), left: pt(INFO.left), right: pt(episode ? INFO.button.right + INFO.button.wide + INFO.button.side + more : INFO.picture.left), flexDirection: 'row', ...(episode && { flexWrap: 'wrap', height: pt(INFO.facts.line), overflow: 'hidden' }) }}>
          <W accessibilityLabel={facts.map((f) => (printed && f === printed[0] ? printed[1] ?? f : f)).join(', ')} size={INFO.facts.size} high={INFO.facts.line} weight="600" num numberOfLines={1} style={{ flexShrink: 1 }}>{facts.join(' · ')}</W>
          {scores.map((s) => <W key={s.name} accessibilityLabel={s.aloud} size={INFO.facts.size} high={INFO.facts.line} num numberOfLines={1} style={{ color: INK.soft, marginLeft: pt(12) }}><W size={INFO.facts.size} high={INFO.facts.line} weight="700" style={{ color: INK.white }}>{s.value}</W>{` ${s.name}`}</W>)}
        </View>
        <View style={{ position: 'absolute', right: pt(INFO.button.right), top: pt(INFO.button.top) }}><Btn on={open && on === 'first'} icon="undo" wide={INFO.button.wide} high={INFO.button.high} side={10} size={INFO.button.size}>From the beginning</Btn></View>
        {episode && <View style={{ position: 'absolute', right: pt(INFO.button.right), top: pt(INFO.button.second) }}><Btn on={open && on === 'series'} icon="info" wide={INFO.button.wide} high={INFO.button.high} side={10} size={INFO.button.size}>Go to the series</Btn></View>}
      </Animated.View>
    </View>
  );
}
