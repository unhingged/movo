import { useEffect } from 'react';
import { View } from 'react-native';
import { pt } from '../stage/pt';
import { Radar } from './Radar';
import { Acts, Come, Go, Head, Lead } from './parts';
import type { Way } from './way';

/** Looking for movo, when somebody was faster than the search. As soon as one answers, it goes on by itself. */
export function Find({ way }: { way: Way }) {
  const { found, look, again } = way.homes, state = look === 'none' || look === 'look' ? look : 'found';
  useEffect(() => { if (state !== 'found') return; const t = setTimeout(() => (found.length > 1 ? way.go('homes', { replace: true }) : way.pick(found[0]!, { replace: true })), 700); return () => clearTimeout(t); }, [state, found.length]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: pt(560) }}>
      <Come><Radar state={state} /></Come>
      <Come i={1}><Head center>{state === 'found' ? 'Found it' : state === 'none' ? 'Nothing here yet' : 'Looking for movo'}</Head></Come>
      <Come i={2}><Lead center>{state === 'found' ? found[0]!.name : state === 'none' ? 'No movo answers on this Wi-Fi. Some routers keep devices apart. Then the address helps.' : 'On the Wi-Fi this TV is on. It takes a moment.'}</Lead></Come>
      {state !== 'found' && <Come i={3}><Acts style={{ justifyContent: 'center' }}>{state === 'none' && <Go key="again" main first onPress={again}>Look again</Go>}<Go key={state} first={state === 'look'} icon="edit" onPress={() => way.go('type')}>Type the address</Go></Acts></Come>}
    </View></View>
  );
}
