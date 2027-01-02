import { useQuery } from '@tanstack/react-query';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { runs, useMe } from '@/api/client';
import { titleQuery } from '@/api/titles';
import { Button, Over, OVER_TIME } from '@/kit';
import { Icon, T } from '@/look';
import { list } from '@/look/text';
import { tell, type Playing } from '@/player';
import { useLast } from './Comes';
import { useKept } from './Grown';
import type { Shape } from './shape';
import type { Sizes } from './sizes';

/** The dark layer behind the card. It lies below Close, so that this way out stays white and can be pressed. Everything under it waits. */
export function Veil({ on }: { on: boolean }) {
  return <Animated.View pointerEvents={on ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,.58)', opacity: on ? 1 : 0, transitionProperty: 'opacity', transitionDuration: OVER_TIME }]} />;
}

/** What is wrong in a sentence, and a button that helps. */
export function Wrong({ p, titleId, name, shape: s, z, onLeave }: { p: Playing; titleId: string; /** When movo couldn't say it */ name?: string; shape: Shape; z: Sizes; onLeave: () => void }) {
  const [kept, seen] = useKept(p.wrong ? 'on' : null), wrong = useLast(p.wrong, !!p.wrong), me = useMe().data?.person, title = useQuery({ ...titleQuery(titleId), enabled: p.wrong?.kind === 'gone' }).data;
  if (!kept || !wrong) return null;
  const t = tell(wrong, { name: p.film?.name ?? name ?? title?.name, at: p.at, runs: runs(me), who: list(title?.owners ?? []), smaller: p.smaller !== null }), low = s.height < 480, /** Upright it ends below Close, however large the letters are */ most = s.kind === 'wide' ? '92%' as const : s.height - 2 * (s.picture.y + 16 + z.hit), does = { again: p.again, smaller: () => { if (p.smaller) p.setMost(p.smaller); }, leave: onLeave, wait: p.wait };
  return (
    <View pointerEvents={seen ? 'box-none' : 'none'} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 16 }]}>
      <Over thick round={z.round + 4} seen={seen} style={{ width: '100%', maxWidth: 440, maxHeight: most }} inner={{ maxHeight: '100%' }}><View accessibilityRole="alert" style={{ flexShrink: 1 }}>
        <ScrollView alwaysBounceVertical={false} contentContainerStyle={{ alignItems: 'center', paddingHorizontal: low ? 22 : 26, paddingTop: low ? 18 : 26, paddingBottom: low ? 16 : 22 }}>
          {!low && <View style={{ marginBottom: 17 }}><Icon name={t.icon} size={34} tone={t.bad ? 'fail' : 'need'} /></View>}
          <T kind="name" center accessibilityRole="header" style={{ fontSize: 23, lineHeight: 28 }}>{t.title}</T>
          {t.text.map((x, i) => <T key={x} center tone="label2" /* No larger than its title, and the buttons stay near */ maxFontSizeMultiplier={2} style={{ marginTop: i ? 6 : 8, fontSize: 16, lineHeight: 21 }}>{x}</T>)}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: low ? 14 : 20 }}><Button main words={16} onPress={does[t.main.does]}>{t.main.text}</Button>{t.second && <Button words={16} onPress={does[t.second.does]}>{t.second.text}</Button>}</View>
        </ScrollView>
      </View></Over>
    </View>
  );
}
