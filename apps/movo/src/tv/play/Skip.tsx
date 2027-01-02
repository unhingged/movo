import Animated from 'react-native-reanimated';
import { pt } from '../stage/pt';
import { Btn, useMoves } from './kit';
import { Pane } from './Pane';
import { useComes } from './comes';
import { CORNER, SIDE } from './where';

/** It comes with the intro and goes with it. While nothing else is on the screen it is chosen, so one press on OK skips. */
export function Skip({ on, up, leaves }: { on: boolean; /** The buttons are there, so it stands above them */ up: boolean; /** It has gone, and only fades away */ leaves?: boolean }) {
  const moves = useMoves(), here = useComes() && !leaves;
  return (
    <Animated.View style={[{ position: 'absolute', right: pt(SIDE), bottom: pt(CORNER.foot), transform: [{ translateY: pt(up ? -CORNER.up : 0) }] }, moves({ transform: [400, 'glide'] })]}>
      <Btn on={on} high={52} side={26} size={18} seen={here} ground={<Pane thick round={26} seen={!leaves} />}>Skip the intro</Btn>
    </Animated.View>
  );
}
