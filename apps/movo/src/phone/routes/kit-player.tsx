import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/kit';
import { clock, InTheDark, T } from '@/look';
import { Player, usePlayer } from '@/player';

/** Only while building: the player with the plainest buttons there are. scripts/flow.sh player */
export default function KitPlayer() {
  const { id = 'm-129' } = useLocalSearchParams<{ id?: string }>(), { playing: p, player } = usePlayer({ titleId: id }), { bottom, top } = useSafeAreaInsets();
  return (
    <InTheDark>
      <Player playing={p} player={player} lift={bottom + 160}>
        <View style={{ position: 'absolute', top: top + 60, left: 16 }}><T style={{ color: '#fff' }}>{`${p.state} ${clock(p.at)} of ${clock(p.length)}${p.intro ? ', intro' : ''}${p.credits ? ', credits' : ''} ${p.speed}x`}</T>{p.wrong && <T tone="fail">{p.wrong.kind}</T>}</View>
        <View style={{ position: 'absolute', bottom: bottom + 20, left: 16, right: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button onPress={p.toggle}>{p.state === 'playing' ? 'Pause' : 'Play'}</Button><Button onPress={() => p.skip(-10)}>Back 10</Button><Button onPress={() => p.jump(p.length - 15)}>Near the end</Button><Button onPress={() => p.setSpeed(p.speed === 1 ? 1.5 : 1)}>Speed</Button><Button onPress={() => p.setSubtitle(p.subtitle ? null : 't1')}>Subtitles</Button>
        </View>
      </Player>
    </InTheDark>
  );
}
