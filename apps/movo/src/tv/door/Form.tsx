import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, TVFocusGuideView, View, type TextInputProps } from 'react-native';
import Animated from 'react-native-reanimated';
import { useCalm } from '@/look';
import type { Line } from '../play/couch';
import { focusOn } from '../stage/focus';
import { C, pt } from '../stage/pt';
import { Spot } from '../stage/Spot';
import { useKeyboard } from '../stage/Typing';
import { useOn, W } from '../stage/W';
import { across, deck, linesOf, lost, type Field, type Mode } from './deck';
import { rowsHere } from './greet';
import { Keys } from './Keys';
import { Here, usePage, type GoOn, type Page, type Ref } from './page';

export interface FormProps {
  field: Field;
  text: string;
  onText: (t: string) => void;
  go: GoOn;
  /** What stands over the keyboard and can be chosen, line by line: how far from the side, and how wide */
  above: { line: Line; bottom: number }[];
  /** Another number: the first letter has the focus again */
  fresh?: number;
  children: ReactNode;
}

/** A page with fields, and the keyboard under them. Up and Down lead to what is nearest, also over a gap. */
export function Form({ field, text, onText, go, above, fresh = 0, children }: FormProps) {
  const all = useRef(new Map<string, Ref>()).current, hands = useRef(new Map<string, (v: Ref | null) => void>()).current, [on, setOn] = useState<string | null>(null), [mode, setMode] = useState<Mode>(field === 'addr' ? '123' : 'abc'), d = useMemo(() => deck(Platform.OS === 'android' || rowsHere(), field, mode), [field, mode]), ready = go.ready && !go.busy, was = useRef(ready);
  const lines = linesOf(above.map((a) => a.line), d, ready), top = 540 - d.low - d.high, ends = [...above.filter((a) => a.line.length).map((a) => a.bottom), ...[...new Set(d.keys.map((k) => k.y))].sort((a, b) => a - b).map((y) => top + y + Math.max(...d.keys.filter((k) => k.y === y).map((k) => k.h)))];
  const page = useMemo<Page>(() => ({ on, at: setOn, keep: (id) => { let f = hands.get(id); if (!f) hands.set(id, (f = (v) => { if (v) all.set(id, v); else all.delete(id); })); return f; } }), [on]);
  useEffect(() => { setMode(field === 'addr' ? '123' : 'abc'); }, [field]);
  useEffect(() => { if (was.current && !ready && on === 'go') { const to = lost(lines, d); if (to) focusOn(all.get(to)); } was.current = ready; }, [ready]);
  const press = useRef<(id: string) => void>(() => {}), hand = useCallback((id: string) => press.current(id), []);
  press.current = (id) => {
    const k = d.keys.find((x) => x.id === id);
    if (!k) return;
    if (id === 'go') { if (ready) go.press(); } else if (id === 'del') onText([...text].slice(0, -1).join('')); else if (k.mode) setMode(k.mode);
    // A capital letter is for one letter, as on every keyboard
    else if (k.types && text.length < 60) { onText(text + k.types); if (mode === 'ABC') setMode('abc'); }
  };
  return (
    <Here value={page}>
      {children}
      <Keys deck={d} mode={mode} go={go} onKey={hand} first={`${field}${fresh}`} />
      {/* Between two lines: from wherever one is to what is nearest */}
      {lines.slice(0, -1).map((_, i) => { const to = across(lines, i, on), v = to ? all.get(to) : undefined; return <TVFocusGuideView key={i} pointerEvents="none" enabled={!!v} destinations={v ? [v as never] : []} style={{ position: 'absolute', left: 0, right: 0, top: pt(ends[i]! + 3), height: pt(4) }} />; })}
    </Here>
  );
}

const NAMES: Record<Field, string> = { who: 'Name or email', pw: 'Password', addr: 'Address' };
const TYPES: Record<Field, Pick<TextInputProps, 'textContentType' | 'autoCapitalize' | 'secureTextEntry' | 'keyboardType' | 'returnKeyType'>> = { who: { textContentType: 'username', autoCapitalize: 'none' }, pw: { textContentType: 'password', secureTextEntry: true, returnKeyType: 'go', autoCapitalize: 'none' }, addr: { keyboardType: 'url', autoCapitalize: 'none' } };
/** One field. on: the keyboard under it types here. OK on it then opens the TV's own keyboard, which takes what somebody says, types on their phone, or keeps as a password. */
export function Box({ field, text, onText, on, wrong, hint, onPick, onDone }: { field: Field; text: string; onText: (t: string) => void; on: boolean; wrong?: boolean; hint?: string; onPick?: () => void; onDone?: () => void }) {
  const page = usePage(), k = useKeyboard({ text, onText, label: NAMES[field], above: NAMES[field], returnKeyType: 'next', onDone, ...TYPES[field] }), keep = page.keep(field);
  const ref = useMemo(() => (v: Ref | null) => { k.frame.current = v; keep(v); }, [keep]), edge = wrong ? `inset 0 0 0 ${pt(2.5)}px ${C.fail}` : on ? `inset 0 0 0 ${pt(2)}px rgba(255,255,255,.5)` : undefined;
  return (
    <View style={{ flex: 1 }}>
      <W size={15} high={20} weight="600" tone="label2" accessible={false} style={{ marginHorizontal: pt(4), marginBottom: pt(7) }}>{NAMES[field]}</W>
      <Spot ref={ref} look="field" round={pt(17)} label={`${NAMES[field]}: ${text ? (field === 'pw' ? 'filled in' : text) : 'empty'}`} hint={on ? "Opens the TV's own keyboard" : undefined} onFocus={() => page.at(field)} onPress={on ? k.open : (onPick ?? k.open)} edge={edge} ground={on ? 'rgba(255,255,255,.2)' : 'rgba(150,156,170,.17)'} inner={{ height: pt(58), paddingHorizontal: pt(20), flexDirection: 'row', alignItems: 'center', gap: pt(3) }}>
        <Typed text={field === 'pw' ? '•'.repeat(text.length) : text} hint={hint} on={on} />
      </Spot>
      {k.field}
    </View>
  );
}
function Typed({ text, hint, on }: { text: string; hint?: string; on: boolean }) {
  const chosen = useOn(), calm = useCalm();
  return <>{text ? <W size={22} high={28} weight="600" numberOfLines={1} ellipsizeMode="head" style={{ flexShrink: 1 }}>{text}</W> : hint ? <W size={22} high={28} numberOfLines={1} style={{ color: chosen ? '#4a4e57' : C.label2 }}>{hint}</W> : null}{on && <Animated.View style={[{ width: pt(2.5), height: pt(28), borderRadius: pt(1), backgroundColor: chosen ? '#111316' : C.label }, !calm && { animationName: { '0%': { opacity: 1 }, '50%': { opacity: 1 }, '51%': { opacity: 0 }, '100%': { opacity: 0 } }, animationDuration: 1100, animationTimingFunction: 'linear', animationIterationCount: 'infinite' }]} />}</>;
}
