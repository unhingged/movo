import { Platform, View } from 'react-native';
import { useAskFor, useTitleAsk } from '@/api/requests';
import type { PlayStart } from '@/api/types';
import { Button, Over, wentWrong, Wide } from '@/kit';
import { CORNER, T, useLarge } from '@/look';
import type { Coming } from '@/player';
import { Comes, useLast } from './Comes';
import type { Shape } from './shape';
import type { Sizes } from './sizes';

/** The next episode comes by itself, and says so ten seconds before. When it isn't here, it can be asked for without leaving the film. */
export function Next({ on, film, coming, shape: s, z, up, controls, locked }: { on: boolean; film: PlayStart; coming: Coming; shape: Shape; z: Sizes; /** The buttons are there, so it stands above them */ up: number; controls: boolean; /** Nobody can press anything on it, so it only says what comes */ locked: boolean }) {
  // Stopped: it comes and goes with the controls, so the credits can be seen
  const there = on && !(coming.stays && (!controls || locked)), f = useLast(film, there), n = useLast(coming, there), large = useLarge(), { kind, edge } = s, e = f.next;
  // An iPhone's line below may be covered, Android's keys may not
  const at = kind === 'tall' ? { left: 12, right: 12, bottom: Platform.OS === 'android' ? edge.bottom + 14 : 30 } : locked ? { right: z.right, top: 22, maxWidth: 340 } : { right: z.right, bottom: 24, width: large ? Math.min(520, s.width - z.left - z.right) : 380 };
  return (
    <Comes on={there} up={kind === 'wide' && !locked ? up : 0} style={at}>{(seen) => <Over thick round={z.round} seen={seen} inner={{ padding: 12, flexDirection: 'row', gap: 14, alignItems: 'center' }}>
      {e ? <>
        {!large && <Wide id={f.titleId} season={e.hasStill ? e.season : null} episode={e.hasStill ? e.episode : null} style={{ width: 116, aspectRatio: 16 / 9, borderRadius: CORNER.wide(13) }} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T kind="small" tone="label2" num accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.4} style={{ fontSize: 14, lineHeight: 19 }}>{n.stays ? 'Next episode' : `Next episode in ${n.left} second${n.left === 1 ? '' : 's'}`}</T>
          <T kind="strong" numberOfLines={2} maxFontSizeMultiplier={1.4}>{e.name ?? `Episode ${e.episode}`}</T>
          {!locked && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}><Button main words={15} icon="play" onPress={n.go}>Watch now</Button>{!n.stays && <Button words={15} onPress={n.stay} hint="The next episode doesn't start by itself">Wait</Button>}</View>}
        </View>
      </> : f.waits && <Missing film={f} locked={locked} onDone={n.stay} />}
    </Over>}</Comes>
  );
}

function Missing({ film: f, locked, onDone }: { film: PlayStart; locked: boolean; onDone: () => void }) {
  const { data } = useTitleAsk(f.titleId), ask = useAskFor(), w = f.waits!, sent = data?.seasons.find((s) => s.number === w.season)?.asked || ask.isSuccess, r = data?.request, whole = w.season !== f.season;
  const send = (): void => void ask.mutateAsync({ ask: { titleId: f.titleId, seasons: whole ? [w.season] : null, episodes: whole ? null : [{ season: w.season, number: w.number }], qualityId: null }, done: () => {} }).catch((e) => wentWrong(e, "That didn't work", send));
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <T kind="small" tone="label2" maxFontSizeMultiplier={1.4} style={{ fontSize: 14, lineHeight: 19 }}>{`Season ${w.season}, episode ${w.number}`}</T>
      <T kind="strong" maxFontSizeMultiplier={1.4}>{!sent ? "The next one isn't here yet" : r && r.state !== 'asked' ? 'It is on its way' : 'You asked for it'}</T>
      {!locked && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
        {sent || !data?.mayAsk ? <Button main words={15} onPress={onDone}>All right</Button> : <><Button main words={15} icon="plus" busy={ask.isPending} onPress={send}>{whole ? `Ask for season ${w.season}` : 'Ask for it'}</Button><Button words={15} onPress={onDone}>Not now</Button></>}
      </View>}
    </View>
  );
}
