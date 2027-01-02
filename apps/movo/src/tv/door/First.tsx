import { View } from 'react-native';
import { useEnded } from '@/api/ended';
import { Again } from '@/lost/Again';
import { Spin } from '../play/kit';
import { Sign } from '../stage/Sign';
import { W } from '../stage/W';
import { pt } from '../stage/pt';
import { Acts, Come, Go, Head, Lead } from './parts';
import type { Way } from './way';

/** What movo is, and the two ways in. It looks for the home meanwhile. */
export function First(p: { way: Way }) { return useEnded() ? <Again onSignIn={() => p.way.go('code')} /> : <Welcome {...p} />; }
function Welcome({ way }: { way: Way }) {
  const { found, look } = way.homes, tone = look === 'none' ? 'need' : look === 'look' ? 'label2' : 'ready';
  const start = () => (look === 'found' ? way.pick(found[0]!) : way.go(look === 'two' ? 'homes' : 'find'));
  return (
    <View style={{ position: 'absolute', left: pt(48), bottom: pt(40), width: pt(620) }}>
      <Come><Head>Movies and series, asked for at home</Head></Come>
      <Come i={1}><Lead>movo runs on a computer in somebody's home. You need an account{'\u00a0'}there, and an invite makes one.</Lead></Come>
      <Come i={2} style={{ zIndex: 1 }}><Acts style={{ marginTop: pt(24) }}><Go main first icon="phone" onPress={start}>Sign in with your phone</Go><Go onPress={() => way.go('invite')}>I have an invite</Go></Acts></Come>
      <Come i={3}><View accessible accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: pt(10), marginTop: pt(22), height: pt(22) }}>{look === 'look' ? <Spin size={18} bold={2.5} /> : <Sign name={look === 'none' ? 'wifioff' : 'wifi'} size={20} tone={tone} />}<W size={16} high={22} style={{ color: '#d3d6dc' }}>{look === 'look' ? 'Looking for movo on this Wi-Fi' : look === 'none' ? 'No movo answers on this Wi-Fi yet' : look === 'two' ? `${found.length === 2 ? 'Two' : found.length} homes answer on this Wi-Fi` : `Found ${found[0]!.name}`}</W></View></Come>
    </View>
  );
}
