import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ApiProblem, queries } from '@/api/client';
import { cardOf, useTitleView } from '@/api/titles';
import { Button, Closes, Empty, Flow, Holds, Page, useHeld, usePhase } from '@/kit';
import { useWhole } from '@/phone/find/ahead';
import { FromDatabase } from '@/phone/find/data';
import { OverPicture, usePicture } from '@/phone/find/room';
import { After } from '@/phone/find/after';
import { Face, useFace, useGone } from '@/phone/find/face';
import { Send } from '@/phone/find/Send';
import { Tubed, useTrailer } from '@/phone/find/tube/useTube';
import { DROID } from '@/kit/Droid';
import type { Scroller } from '@/kit/props';
import { PadBelow } from '@/phone/pad/title/below';
import { PadTop, usePadTop } from '@/phone/pad/title/top';
import { usePad } from '@/look';
import { Light } from '@/phone/parts/Light';
import { Within } from '@/phone/parts/Within';

/** One film or series: what it is, whether it is here, how to get it or watch it, and everything about it. ?season=2 opens that season. */
export default function Title() {
  const { id = '', season } = useLocalSearchParams<{ id: string; season?: string }>(), router = useRouter(), phase = usePhase(), [moved] = useState(phase !== 'stands'), q = useTitleView(id), now = q.data, card = useMemo(() => cardOf(id), [id]), pad = usePad(), /* A phone's top is as high as its words make it, and says so */ least = useFace(), [tall, setTall] = useState(0), topped = usePadTop(), high = pad ? topped : tall || least, gone = useGone(high), { past, onScroll } = usePicture(high, pad ? undefined : gone), open = season ? Number(season) : undefined, all = useWhole(id, now, open), /* What comes while the page moves would take pictures away from it, so it waits */ { t, whole } = useHeld({ t: now, whole: all }, phase === 'moves'), known = t ?? card, [late] = useState(!whole), [came, setCame] = useState(!late), stands = useCallback(() => setCame(true), []), list = useRef<Scroller | null>(null), tube = useTrailer(list);
  if (q.error && !t) {
    if (q.error instanceof ApiProblem && q.error.code === 'missing') return <Page title="Title"><Closes /><Empty icon="film" title="This title is gone" action={<Button main onPress={() => router.dismissTo('/')}>Go to Home</Button>}>It may have been removed from the movie database.</Empty></Page>;
    return <Page title={card?.name ?? 'Title'}><Closes /><FromDatabase of={q}>{() => null}</FromDatabase></Page>;
  }
  const shown = known ?? { id, name: '', hasPoster: true, hasBackdrop: true, hasLettering: true };
  const again = () => Promise.all([['titles', 'one', id], ['requests', 'title', id], ['play'], ['subtitles', 'title', id]].map((queryKey) => queries.invalidateQueries({ queryKey })));
  return (
    <Holds value={phase === 'moves'}><Tubed value={tube}><Page title={known?.name ?? ''} art wide tools={known && !tube.full ? <Send of={known} /> : undefined} onRefresh={again} onScroll={onScroll} scroller={list} still={tube.full}>
      {/* The start of the trailer's line lies near the edge, where a finger would take the page away */}
      <Closes only={tube.full ? 'none' : tube.on ? 'rim' : undefined} />
      {!DROID && !pad && <Stack.Screen options={{ headerShown: !tube.full, gestureEnabled: !tube.full }} />}
      <Light within of={id} much={1} />
      <OverPicture title={known?.name ?? ''} past={past} />
      {pad ? <PadTop of={t} card={card} whole={whole} onCame={stands} known={shown} /> : <Face of={t} card={card} whole={whole} onCame={stands} onHigh={setTall} known={shown} />}
      {/* It is much to draw, and would hold up the words while they come */}
      {t && whole && came && phase === 'stands' && <Within of={id} much={1}><Flow comes={late || moved}>{pad ? <PadBelow of={t} typed={open} /> : <After of={t} typed={open} />}</Flow></Within>}
    </Page></Tubed></Holds>
  );
}
