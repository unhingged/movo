import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import { FILM_GLASS, Over, Press } from '@/kit';
import { CORNER, Icon, type IconName } from '@/look';
import type { Playing } from '@/player';
import type { Corner } from '@/player/spot';
import { Ring } from './Middle';
import { HIT, lit, waves } from './waves';

const NEXT: Record<Corner, Corner> = { br: 'bl', bl: 'tl', tl: 'tr', tr: 'br' };

/** What lies on the small window: large again, away with it, and pause. */
export function Little({ p, name, corner, onLarge, onClose, onCorner }: { p: Playing; name: string; corner: Corner; onLarge: () => void; onClose: () => void; onCorner: (to: Corner) => void }) {
  const runs = p.state === 'playing' || p.state === 'waiting' || p.state === 'starting';
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,.5)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,.5)']} locations={[0, 0.46, 0.6, 1]} style={[StyleSheet.absoluteFill, { borderRadius: CORNER.wide(16) }]} />
      {(p.state === 'starting' || p.state === 'waiting') && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><Ring /></View>}
      {/* Pressing it anywhere makes it large again, and there it says what is wrong */}
      {p.state === 'failed' && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,.58)', borderRadius: CORNER.wide(16) }]}><Icon name="warn" size={30} tone="need" /></View>}
      <One icon="full" label={`Make ${name} large again`} onPress={onLarge} at={{ left: 0, top: 0 }} hint={p.state === 'failed' ? 'It stopped. There movo says why' : undefined} onCorner={() => onCorner(NEXT[corner])} />
      <One icon="close" label={`Close ${name}`} onPress={onClose} at={{ right: 0, top: 0 }} />
      {p.state !== 'failed' && <One icon={runs ? 'pause' : 'play'} solid label={runs ? 'Pause' : 'Play'} onPress={p.toggle} at={{ left: 0, bottom: 0 }} />}
    </View>
  );
}

/** On Android a button without any colour lets the press through to the picture under it, and that would make it large */
const HARDLY = 'rgba(0,0,0,.01)', SPOT = Math.max(46, HIT);

const One = ({ icon, label, onPress, at, solid, hint, onCorner }: { icon: IconName; label: string; onPress: () => void; at: object; solid?: boolean; hint?: string; /** For a screen reader, which can't pull it */ onCorner?: () => void }) => (
  <Press {...waves(HIT / 2, { position: 'absolute', ...at })} label={label} hint={hint} onPress={onPress} actions={onCorner && [{ name: 'corner', label: 'Move it to another corner' }]} onAction={onCorner && ((e) => { if (e.nativeEvent.actionName === 'corner') onCorner(); })} round={22} sink={FILM_GLASS || HIT > 44 ? 1 : 0.9}>
    {({ pressed }) => <View style={{ width: SPOT, height: SPOT, alignItems: 'center', justifyContent: 'center', backgroundColor: HARDLY }}><Over thick round={18} answers style={{ width: 36, height: 36 }} inner={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: lit(pressed) && !FILM_GLASS ? 'rgba(255,255,255,.2)' : undefined }}><Icon name={icon} size={20} bold={2.4} color="#fff" solid={solid} /></Over></View>}
  </Press>
);
