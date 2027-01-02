import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { pt } from '../stage/pt';
import { W } from '../stage/W';
import { MENUS, type Menu } from './couch';
import { ANDROID, Ic, INK, Ink, inkOf, Mark, Spot, useMoves, type Sign } from './kit';
import { Pane } from './Pane';
import { PART, TOOL, toolLeft } from './where';

const ALL: Record<Menu, { icon: Sign; name: string }> = { subs: { icon: 'captions', name: 'Subtitles' }, sound: { icon: 'wave', name: 'Sound' }, speed: { icon: 'gauge', name: 'Speed and picture' } };
export const TOOLS = MENUS.map((menu) => ({ menu, ...ALL[menu] }));

/** Subtitles, sound, and speed with the picture: three round buttons at the right, each by itself. */
export function Tools({ seen, on, open }: { seen: boolean; on: string | null; /** Whose menu is open */ open: Menu | null }) {
  return <>{TOOLS.map((t, i) => <Tool key={t.menu} left={toolLeft(i)} on={on === `t:${t.menu}`} open={open === t.menu} named={on === `t:${t.menu}` && !open} seen={seen} icon={t.icon}>{t.name}</Tool>)}</>;
}

const ROUND = TOOL.size / 2;
function Tool({ left, on, open, named, seen, icon, children }: { left: number; on: boolean; open: boolean; named: boolean; seen: boolean; icon: Sign; children: string }) {
  const moves = useMoves(), fade = (to: boolean, ms = 220) => [{ opacity: to ? 1 : 0 }, moves({ opacity: [ms, 'ease'] })];
  return (
    <View style={{ position: 'absolute', left: pt(left), top: 0, zIndex: on ? 2 : 0 }}>
      {/* What the chosen one is called, above it, where the small line stands at the left. It ends with its button, as its menu does */}
      <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute', right: 0, width: pt(200), top: pt(PART.middle - PART.line / 2 - TOOL.middle + ROUND - (ANDROID ? TOOL.frame : 0)), alignItems: 'flex-end' }, ...fade(seen && named, 160)]}><W size={TOOL.said} high={PART.line} weight="600" numberOfLines={1} style={{ color: INK.white }}>{children}</W></Animated.View>
      <Spot on={on} label={children} state={{ expanded: open }}>
        <Animated.View collapsable={false} style={[{ width: pt(TOOL.size), height: pt(TOOL.size), transform: [{ scale: on && seen ? TOOL.grows : 1 }] }, moves({ transform: [300, 'snap'] })]}>
          <Pane round={ROUND} seen={seen} />
          <Animated.View style={[{ flex: 1, alignItems: 'center', justifyContent: 'center' }, ...fade(seen)]}>
            <Open is={open} round={ROUND} />
            <Mark on={on} round={ROUND} />
            <Ink on={on}>{(dark) => <Ic name={icon} size={TOOL.icon} color={inkOf(dark)} />}</Ink>
          </Animated.View>
        </Animated.View>
      </Spot>
    </View>
  );
}

/** Lighter than the glass around it: what it opens is open. */
export function Open({ is, round }: { is: boolean; round: number }) {
  const moves = useMoves();
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: pt(round), backgroundColor: 'rgba(255,255,255,.23)', opacity: is ? 1 : 0 }, moves({ opacity: [160, 'ease'] })]} />;
}
