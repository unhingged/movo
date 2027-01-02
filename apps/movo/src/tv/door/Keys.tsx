import { memo } from 'react';
import { View } from 'react-native';
import { C, INSET, pt } from '../stage/pt';
import { Sign } from '../stage/Sign';
import { Spot } from '../stage/Spot';
import { W } from '../stage/W';
import { nameOf, type Deck, type Key, type Mode } from './deck';
import { usePage, type GoOn } from './page';
import { Come } from './parts';

/** The keyboard: one long line on an Apple TV, rows on an Android TV. first: the first letter has the focus again whenever this changes. */
export function Keys({ deck: d, mode, go, onKey, first }: { deck: Deck; mode: Mode; go: GoOn; onKey: (id: string) => void; first: string }) {
  const { at, keep } = usePage();
  return (
    <View accessibilityLabel="Keyboard" style={{ position: 'absolute', left: pt(d.left), width: pt(d.width), bottom: pt(d.low), height: pt(d.high) }}>
      <Come i={2} style={{ flex: 1 }}>
        {d.ground && <View pointerEvents="none" style={{ position: 'absolute', left: pt(-10), right: pt(-10), top: pt(d.ground.y), height: pt(d.ground.h), borderRadius: pt(20), backgroundColor: 'rgba(150,156,170,.12)' }} />}
        {d.keys.map((k) => (k.id === 'go' ? null : <One key={`${k.id === 'k0' ? first : ''}${k.id}`} k={k} on={k.mode ? k.mode === mode : false} rows={!d.ground} at={at} keep={keep} press={onKey} />))}
        <Next k={d.keys.find((k) => k.id === 'go')!} go={go} at={at} keep={keep} press={onKey} />
      </Come>
    </View>
  );
}
interface Hands { at: (id: string) => void; keep: ReturnType<typeof usePage>['keep']; press: (id: string) => void }

const One = memo(function One({ k, on, rows, at, keep, press }: { k: Key; on: boolean; rows: boolean } & Hands) {
  const wide = k.look === 'wide', says = k.id === 'space' ? 'Space' : k.id === 'del' ? 'Delete' : (k.mode ?? k.types ?? '');
  return (
    <Spot ref={keep(k.id)} look={wide ? 'wide' : 'key'} round={pt(12)} first={k.id === 'k0'} label={nameOf(says)} state={k.mode ? { selected: on } : undefined} onFocus={() => at(k.id)} onPress={() => press(k.id)} ground={wide ? (on ? C.fill2 : C.fill) : rows ? C.fill : undefined}
      style={{ position: 'absolute', left: pt(k.x), top: pt(k.y), width: pt(k.w) }} inner={{ height: pt(k.h), alignItems: 'center', justifyContent: 'center' }}>
      {k.id === 'del' ? <Sign name="backspace" size={24} /> : <W size={wide ? 17 : 23} high={wide ? 22 : 30} weight="500">{says}</W>}
    </Spot>
  );
}, (a, b) => a.k.id === b.k.id && a.k.types === b.k.types && a.k.x === b.k.x && a.k.w === b.k.w && a.on === b.on && a.press === b.press);

/** Goes on. With nothing to go on with it can't be reached, and it says so by being faint. */
function Next({ k, go, at, keep, press }: { k: Key; go: GoOn } & Hands) {
  const at_ = { position: 'absolute', left: pt(k.x), top: pt(k.y), width: pt(k.w) } as const, inner = { height: pt(k.h), alignItems: 'center', justifyContent: 'center' } as const, says = <W size={18} high={22} weight="600" numberOfLines={1}>{go.label}</W>;
  // Apple's focus would go to a button that is only marked as switched off
  if (!go.ready) return <View accessible accessibilityRole="button" accessibilityLabel={go.label} accessibilityState={{ disabled: true }} style={[at_, inner, { opacity: 0.42, borderRadius: pt(23), backgroundColor: 'rgba(255,255,255,.26)', boxShadow: INSET }]}>{says}</View>;
  return <Spot ref={keep('go')} look="way" round={pt(23)} label={go.label} state={{ busy: !!go.busy }} onFocus={() => at('go')} onPress={() => press('go')} edge={INSET} ground="rgba(255,255,255,.26)" style={at_} inner={inner}>{says}</Spot>;
}
