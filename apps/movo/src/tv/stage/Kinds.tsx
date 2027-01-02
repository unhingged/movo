import { useContext, useEffect, type ComponentRef, type ReactNode, type Ref } from 'react';
import { TVFocusGuideView, View } from 'react-native';
import { InRoom } from './keep';
import { countSays } from './places';
import { pt } from './pt';
import { Sign, type SignName } from './Sign';
import { LIBRARY, SIDE_MENU } from './sizes';
import { Spot } from './Spot';
import { useOn, W } from './W';

const L = LIBRARY.list, E = SIDE_MENU.entry;
/** As in the menu at the side (Side.tsx) */
const HERE = 'rgba(255,255,255,.13)', REST = 'rgba(255,255,255,.76)', WAITS = '#ffb765', ON_WAITS = '#241503';

/**
 * What a page is narrowed down by, in a list at its left. It always stands there and never moves, whatever the page beside it does.
 * From any height of the page Left leads into it, to where somebody last was in it. Left from it opens the menu.
 */
export const Kinds = ({ label, children }: { label: string; children: ReactNode }) => (
  <TVFocusGuideView autoFocus accessibilityLabel={label} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: pt(L.wide) }}>{children}</TVFocusGuideView>
);

/** One entry. at: its place from the top, a free one counts too. on: it is what the page shows now. */
export function Kind({ at, icon, title, on, first, count = 0, role = 'button', label, onPress, ref }: { at: number; icon: SignName; title: string; on?: boolean; first?: boolean; /** So many things wait there */ count?: number; role?: 'button' | 'tab'; label?: string; onPress: () => void; ref?: Ref<ComponentRef<typeof View>> }) {
  return (
    <Spot ref={ref} look="place" round={pt(E.high / 2)} role={role} label={label ?? title} state={on === undefined ? undefined : { selected: on }} first={first} ground={on ? HERE : undefined} onPress={onPress} style={{ position: 'absolute', left: pt(L.left), top: pt(L.top + L.every * at) }} inner={{ width: pt(E.wide), height: pt(E.high), flexDirection: 'row', alignItems: 'center' }}>
      <Says icon={icon} title={title} on={!!on} count={count} />
    </Spot>
  );
}
function Says({ icon, title, on, count }: { icon: SignName; title: string; on: boolean; count: number }) {
  const ink = useOn() ? '#000' : on ? '#fff' : REST;
  return (
    <>
      <View style={{ width: pt(2 * E.middle), alignItems: 'center' }}><Sign name={icon} size={E.icon} color={ink} bold={2.3} /></View>
      {/* A long genre, or large text: smaller letters say more than half a word */}
      <W size={E.size} high={E.line} weight="500" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ flex: 1, marginLeft: pt(E.word - 2 * E.middle), color: ink }}>{title}</W>
      {count > 0 ? <View style={{ marginLeft: pt(4), marginRight: pt(E.right), minWidth: pt(E.count), height: pt(E.count), borderRadius: pt(E.count / 2), paddingHorizontal: pt(4), alignItems: 'center', justifyContent: 'center', backgroundColor: WAITS }}><W size={11} weight="700" num style={{ color: ON_WAITS, lineHeight: undefined }}>{countSays(count)}</W></View> : <View style={{ width: pt(E.right) }} />}
    </>
  );
}
/** A few words under the last entry: what movo is doing just now. Nothing above them moves when they come or go. */
export const KindNote = ({ at, need, title, children }: { at: number; /** Somebody has to do something */ need?: boolean; title: string; children: string }) => (
  <View accessible accessibilityLiveRegion="polite" accessibilityLabel={`${title}. ${children}`} style={{ position: 'absolute', left: pt(L.left + E.middle - E.icon / 2), width: pt(E.wide - E.middle + E.icon / 2), top: pt(L.top + L.every * at + L.note) }}>
    <W size={11.5} high={15} weight="600" style={{ color: need ? WAITS : '#fff' }}>{title}</W>
    <W size={11.5} high={15} weight="500" tone="label2" style={{ marginTop: pt(2) }}>{children}</W>
  </View>
);

/** For the page beside such a list: Back brings it to its start, and when something else is asked for it begins there anew. of: what it shows now. */
export function Apart({ of }: { of: string }) {
  const room = useContext(InRoom);
  useEffect(() => { if (!room) return; room.apart = true; return () => { room.apart = false; }; }, [room]);
  useEffect(() => { if (room && room.far > 0) { room.jump?.(0); room.far = 0; } }, [of]);
  return null;
}
