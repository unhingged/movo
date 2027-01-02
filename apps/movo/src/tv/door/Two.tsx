import { View } from 'react-native';
import { Group, Row } from '../stage/lists';
import { pt } from '../stage/pt';
import { Come, Head, Lead, Left } from './parts';
import type { Way } from './way';

/** Two homes on one Wi-Fi. */
export function Two({ way }: { way: Way }) {
  return (
    <>
      <Left><Come><Head>{`${way.homes.found.length > 2 ? way.homes.found.length : 'Two'} homes answer`}</Head></Come><Come i={1}><Lead>Each home has its own library, requests and account. You can add the other one later.</Lead></Come></Left>
      <View pointerEvents="box-none" style={{ position: 'absolute', right: pt(48), top: 0, bottom: 0, width: pt(400), justifyContent: 'center' }}><Come i={2}><Group after={0}>{way.homes.found.map((h, i) => <Row key={h.base} first={!i} icon="home" title={h.name} sub={h.at} high={84} size={[[20, 26], [16, 21]]} onPress={() => way.pick(h)} />)}</Group></Come></View>
    </>
  );
}
