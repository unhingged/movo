import { useContext } from 'react';
import { View } from 'react-native';
import type { RequestState } from '@/api/types';
import { mix, say, veil, type Step } from '@/look';
import { inkOf } from './Cover';
import { pt } from './pt';
import { Sign } from './Sign';
import { OnArt, useInk, W } from './W';

const NAMES = ['Asked', 'Approved', 'Found', 'Downloading', 'Ready'];
const AT: Record<RequestState, number> = { asked: 0, declined: 0, approved: 1, searching: 1, nothing: 1, found: 2, downloading: 3, importing: 3, ready: 4 };
/** Five frames: where a title is on its way home, as kit/pieces.tsx has them on a phone. big: with words, for the page of one request. */
export function Five({ of: r, big, bare, small }: { of: Step; big?: boolean; /** Large, without its words */ bare?: boolean; /** Its words are smaller, on the page of a title */ small?: boolean }) {
  const c = useInk(), over = useContext(OnArt), { tone, text } = say(r), full = r.state === 'ready', now = AT[r.state], ink = full ? c.ready : tone === 'off' ? c.label3 : tone === 'run' || tone === 'ready' ? c.run : c[inkOf(tone)];
  const high = big ? 32 : 11, round = big ? 8 : high * 0.28, rim = big ? 2 : 1.5, off = rim + 1;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={text} style={{ flexDirection: 'row', gap: pt(big ? 8 : 3), alignItems: 'flex-start', alignSelf: big ? 'stretch' : 'flex-start', padding: pt(big ? off : 2) }}>
      {NAMES.map((name, i) => {
        const done = i < now || full, here = i === now && !full, part = i === 3 && r.state === 'downloading' ? r.percent : i <= now ? 100 : 0;
        return (
          <View key={name} style={big ? { flex: 1, minWidth: 0 } : { width: pt(22), marginHorizontal: here ? pt(2) : 0 }}>
            <View style={{ height: pt(high), borderRadius: pt(round), overflow: 'hidden', backgroundColor: here ? over ? veil(ink, 0.42) : mix(ink, c.card, 0.32) : c.fill2, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${part}%`, backgroundColor: ink }} />
              {big && done && <Sign name={i === 4 ? 'play' : 'check'} size={15} color={over ? 'rgba(255,255,255,.3)' : c.card} bold={3} solid={i === 4} />}
            </View>
            {here && <View pointerEvents="none" style={{ position: 'absolute', left: pt(-off), right: pt(-off), top: pt(-off), height: pt(high + off * 2), borderRadius: pt(round + off), borderWidth: pt(rim), borderColor: ink, opacity: 0.62 }} />}
            {big && !bare && <W size={small ? 12 : 14} high={small ? 16 : 18} center num weight={done || here ? '600' : '400'} tone={done || here ? 'label' : 'label2'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ marginTop: pt(9), /* "Downloading" is wider than its frame there, and the words beside it are short */ marginHorizontal: pt(small ? -12 : 0) }}>{name}</W>}
          </View>
        );
      })}
    </View>
  );
}
