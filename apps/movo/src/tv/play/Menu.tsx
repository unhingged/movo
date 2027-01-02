import { memo, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useCalm } from '@/look';
import { pt } from '../stage/pt';
import { GLIDE } from '../stage/Spot';
import { W } from '../stage/W';
import { MENUS, type Menu as Which } from './couch';
import { ANDROID, Btn, FILL, Ic, INK, Ink, inkOf, Mark, NOW, PICK, Spin, Spot, useMoves, useShown } from './kit';
import { MENU, MENU_FOOT, TOOL, toolRight } from './where';
import { Pane } from './Pane';
import type { Part, Pick } from './panel';
import { TOOLS } from './Tools';

const WIDE = MENU.wide, HIGH = MENU.high, FADES_AT = 32;
export const GROWS = 240, GOES = 140;

/** A menu stands over its button, ends with it at the right, and grows out of it. The film goes on beside it and shows at once what was chosen. panel.ts says what is in it. */
export const Menu = memo(function Menu({ which, parts, on, leaves }: { which: Which; parts: Part[]; on: string | null; /** It was closed, and only fades away */ leaves?: boolean }) {
  const calm = useCalm(), moves = useMoves(), [, again] = useState(0), [here, come] = useState(false), blocks = useRef(new Map<number, number>()).current, spots = useRef(new Map<string, { block: number; y: number; h: number }>()).current, whole = useRef(0), to = useRef(0), ready = useRef(false);
  useEffect(() => come(true), []);
  // What is chosen comes to the middle, unless it can be seen well where it is
  const s = on === null ? undefined : spots.get(on), y = s ? (blocks.get(s.block) ?? 0) + s.y : 0, most = Math.max(0, whole.current - HIGH);
  if (s && whole.current) to.current = y - to.current > 24 && y + s.h - to.current < HIGH - FADES_AT ? Math.min(to.current, most) : Math.max(0, Math.min(y + s.h / 2 - HIGH / 2, most));
  const glides = ready.current; if (s && whole.current) ready.current = true;
  const size = (n: number) => n / pt(1), place = (id: string, block: number, top: number, h: number) => { const was = spots.get(id); if (was?.block === block && was.y === top && was.h === h) return; spots.set(id, { block, y: top, h }); if (id === on) again((n) => n + 1); };
  // There is more further down: the lowest rows fade out there. The end is reached when nothing is left below
  const end = to.current + HIGH, more = most - to.current > 6, dim = (top: number, h: number) => (more && top + h > end - FADES_AT / 3 ? Math.max(0.12, Math.min(1, (end - top - h * 0.3) / (h * 1.1))) : 1), tool = TOOLS.find((t) => t.menu === which)!;
  const seen = here && !leaves;
  return (
    <Animated.View accessibilityViewIsModal accessibilityLabel={tool.name} style={[{ position: 'absolute', right: pt(toolRight(MENUS.indexOf(which))), bottom: pt(MENU_FOOT), width: pt(WIDE), transformOrigin: [pt(WIDE - TOOL.size / 2), '100%', 0] }, !calm && ({ animationName: { from: { transform: [{ scale: 0.5 }] }, to: { transform: [{ scale: 1 }] } }, animationDuration: GROWS, animationTimingFunction: GLIDE } as object)]}>
      <Pane thick round={MENU.round} seen={!leaves} ms={leaves ? GOES : calm ? 160 : GROWS} />
      <Animated.View style={[{ maxHeight: pt(HIGH), borderRadius: pt(MENU.round), overflow: 'hidden', opacity: seen ? 1 : 0.02 }, moves({ opacity: [leaves ? GOES : 200, 'ease'] })]}>
        <Animated.View onLayout={(e) => { const h = size(e.nativeEvent.layout.height); if (h !== whole.current) { whole.current = h; again((n) => n + 1); } }} style={[{ paddingVertical: pt(MENU.top), paddingHorizontal: pt(MENU.in), transform: [{ translateY: pt(-to.current) }] }, glides && moves({ transform: [420, 'glide'] })]}>
          {parts.map((x, i) => (
            <View key={`${x.kind}-${i}`} style={x.kind === 'few' && !x.one && i > 1 ? { marginTop: pt(7.5), paddingTop: pt(1.5), borderTopWidth: pt(1), borderTopColor: 'rgba(255,255,255,.16)' } : undefined} onLayout={(e) => { const top = size(e.nativeEvent.layout.y); if (blocks.get(i) !== top) { blocks.set(i, top); again((n) => n + 1); } }}>
              <One part={x} first={i === 0} on={on} dim={(top, h) => dim((blocks.get(i) ?? 0) + top, h)} place={(id, top, h) => place(id, i, size(top), size(h))} of={(id) => spots.get(id)} />
            </View>
          ))}
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
});

interface OneProps { part: Part; first: boolean; on: string | null; dim: (top: number, high: number) => number; place: (id: string, top: number, high: number) => void; of: (id: string) => { y: number; h: number } | undefined }
function One({ part: x, first, on, dim, place, of }: OneProps) {
  switch (x.kind) {
    case 'head': return <Dim by={dim(0, first ? 27 : 35)}><W accessibilityRole="header" size={MENU.head.size} high={MENU.head.line} weight="600" style={{ marginTop: pt(MENU.head.over + (first ? 0 : 8)), marginBottom: pt(MENU.head.under), marginHorizontal: pt(7.5), color: INK.quiet }}>{x.text}</W></Dim>;
    case 'note': return <Spot on={on === 'note'} role="text" label={x.text}><W accessible={false} size={MENU.row.size} high={MENU.row.line} style={{ marginHorizontal: pt(7.5), marginBottom: pt(8), color: INK.grey }}>{x.text}</W></Spot>;
    case 'few': return <View accessibilityRole={x.one ? 'radiogroup' : undefined} accessibilityLabel={x.label}>{x.rows.map((r) => { const at = of(r.id); return <View key={r.id} onLayout={(e) => place(r.id, e.nativeEvent.layout.y, e.nativeEvent.layout.height)}><Dim by={at ? dim(at.y, at.h) : 1}><Line row={r} on={on === r.id} /></Dim></View>; })}</View>;
    case 'seg': return (
      <Dim by={dim(0, MENU.row.high)}><View accessibilityLabel={x.label} onLayout={(e) => x.items.forEach((i) => place(i.id, e.nativeEvent.layout.y, e.nativeEvent.layout.height))} style={{ flexDirection: 'row', padding: pt(2), borderRadius: pt(MENU.row.high / 2), backgroundColor: FILL }}>
        {x.items.map((i) => <Spot key={i.id} on={on === i.id} role="radio" label={i.name} hint={x.label} state={{ selected: i.on, checked: i.on }} style={{ flex: 1 }}><Seg on={on === i.id} now={i.on}>{i.name}</Seg></Spot>)}
      </View></Dim>
    );
    case 'when': return (
      <Dim by={dim(0, MENU.row.high)}><View onLayout={(e) => ['move:-1', 'move:1'].forEach((id) => place(id, e.nativeEvent.layout.y, e.nativeEvent.layout.height))} style={{ flexDirection: 'row', alignItems: 'center', gap: pt(6) }}>
        <Btn on={on === 'move:-1'} flat high={MENU.row.high} side={10} size={MENU.row.size} label={`Subtitles earlier. Now: ${x.says}`}>Earlier</Btn><W size={MENU.row.says} high={MENU.row.below} center num style={{ flex: 1 }}>{x.says}</W><Btn on={on === 'move:1'} flat high={MENU.row.high} side={10} size={MENU.row.size} label={`Subtitles later. Now: ${x.says}`}>Later</Btn>
      </View></Dim>
    );
    case 'how': return <Dim by={dim(0, 50)}><W size={MENU.row.says} high={MENU.row.below} style={{ marginTop: pt(10), marginBottom: pt(6), marginHorizontal: pt(7.5), color: INK.quiet }}>{x.word && <><W size={MENU.row.says} high={MENU.row.below} weight="600">{x.word}</W>{' '}</>}{x.text}</W></Dim>;
  }
}
function Dim({ by, children }: { by: number; children: React.ReactNode }) {
  const moves = useMoves();
  return <Animated.View needsOffscreenAlphaCompositing={ANDROID && by < 1} style={[{ opacity: by }, moves({ opacity: [240, 'ease'] })]}>{children}</Animated.View>;
}

const SEG = MENU.row.high - 4;
function Seg({ on: chosen, now, children }: { on: boolean; now: boolean; children: string }) {
  const moves = useMoves(), on = useShown(chosen);
  return (
    <Animated.View collapsable={false} style={[{ minHeight: pt(SEG), borderRadius: pt(SEG / 2), alignItems: 'center', justifyContent: 'center', transform: [{ scale: on ? PICK.small : 1 }] }, moves({ transform: [300, 'snap'] })]}>
      {now && <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: pt(SEG / 2), backgroundColor: NOW }} />}
      <Mark on={on} round={SEG / 2} flat />
      <Ink on={on}>{(dark) => <W size={MENU.row.says} high={MENU.row.below} weight="600" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color: inkOf(dark) }}>{children}</W>}</Ink>
    </Animated.View>
  );
}

function Line({ row: r, on: chosen }: { row: Pick; on: boolean }) {
  const moves = useMoves(), on = useShown(chosen), quiet = (dark: boolean) => (dark ? PICK.ink2 : INK.quiet);
  const inner = (
    <Animated.View collapsable={false} style={[{ minHeight: pt(MENU.row.high), paddingVertical: pt(MENU.row.pad), paddingLeft: pt(MENU.row.left), paddingRight: pt(MENU.row.left), justifyContent: 'center', transform: [{ scale: on ? PICK.row : 1 }] }, moves({ transform: [300, 'snap'] })]}>
      <Mark on={on} round={MENU.row.high / 2} flat />
      <Ink on={on} style={{ flexDirection: 'row', alignItems: 'center', gap: pt(MENU.row.words - MENU.row.left - MENU.row.sign) }}>{(dark) => <>
        {/* The tick stands in front, and those without one leave its place free */}
        {r.on !== undefined ? <View style={{ width: pt(MENU.row.sign), height: pt(MENU.row.sign) }}>{r.on && <Ic name="check" size={MENU.row.sign} bold={2.8} color={inkOf(dark)} />}</View> : r.busy ? <Spin size={MENU.row.sign} bold={2} /> : r.icon && <Ic name={r.icon} size={MENU.row.sign} color={quiet(dark)} />}
        <View style={{ flex: 1, minWidth: 0 }}><W size={MENU.row.size} high={MENU.row.line} weight="600" style={{ color: inkOf(dark) }}>{r.name}</W>{!!r.says && <W size={MENU.row.says} high={MENU.row.below} style={{ color: quiet(dark) }}>{r.says}</W>}</View>
      </>}</Ink>
    </Animated.View>
  ), label = r.says ? `${r.name}, ${r.says}` : r.name;
  // What movo is at can't be pressed, but it can be read
  return r.still ? <View accessible accessibilityLabel={label} accessibilityLiveRegion="polite">{inner}</View> : <Spot on={chosen} role={r.on === undefined ? 'button' : 'radio'} label={label} state={r.on === undefined ? undefined : { selected: r.on, checked: r.on }}>{inner}</Spot>;
}
