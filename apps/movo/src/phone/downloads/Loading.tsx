import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { problem } from '@/api/client';
import { useAct } from '@/api/downloads';
import type { DownloadView } from '@/api/types';
import { Bar, Button, Poster, Press, Stack, Swipe, WrongHere } from '@/kit';
import { Icon, T, useLarge } from '@/look';
import { loadSays } from './says';

/** One download: what it is, how far, and a button to pause it. Pulling the row aside removes it, and so does its own sheet. */
export function Loading({ of: d }: { of: DownloadView }) {
  const router = useRouter(), large = useLarge(), act = useAct(d.id), wrong = problem(act.error), name = d.title.name, stuck = d.stuck, { what, says, tone, icon, runs } = loadSays(d);
  const remove = () => router.push({ pathname: '/sheet/connection', params: { what: 'remove', id: d.id } }), open = () => (d.requestId ? router.push({ pathname: '/request/[id]', params: { id: d.requestId } }) : router.push({ pathname: '/sheet/connection', params: { what: 'download', id: d.id } }));
  return (
    <Swipe acts={[{ label: 'Remove', icon: 'trash', danger: true, onPress: remove }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 14 }}>
        <Press sink={1} round={12} style={{ flex: 1 }} label={[name, what, says, stuck && `${Math.round(d.percent)}%`].filter(Boolean).join(', ')} onPress={open} actions={[{ name: 'remove', label: 'Remove' }]} onAction={(e) => { if (e.nativeEvent.actionName === 'remove') remove(); }}>
          <Stack right={12} cover={<Poster id={d.title.id} title={name} size="m" quiet none={!d.title.id} />} end={!runs && <View style={{ marginLeft: 14 /* as much room as the button needs, so the bar keeps its length */ }}><Icon name="next" size={16} tone="label3" bold={2.4} /></View>}>
            <View style={large ? undefined : { flex: 1, minWidth: 0 }}>
              <T kind="strong">{name}</T>
              {!!what && <T kind="small" tone="label2" num>{what}</T>}
              <View style={{ marginTop: 8, marginBottom: 6 }}><Bar at={(d.copy?.percent ?? d.percent) / 100} tone={stuck ? 'need' : d.paused ? 'off' : 'run'} high={6} /></View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 5 }}><View style={{ paddingTop: 2.5 }}><Icon name={icon} size={15} bold={2.5} tone={tone === 'off' ? 'label' : tone} grows /></View><T kind="small" num tone={tone === 'off' ? 'label' : tone} style={{ flex: 1, fontWeight: '600' }}>{says}</T></View>
              <WrongHere wrong={wrong} />
            </View>
          </Stack>
        </Press>
        {runs && <Button round style={{ alignSelf: 'center' }} icon={d.paused ? 'play' : 'pause'} busy={act.isPending} feel="choose" label={`${d.paused ? 'Resume' : 'Pause'} ${name}`} onPress={() => act.mutate(d.paused ? 'resume' : 'pause')}>{''}</Button>}
      </View>
    </Swipe>
  );
}
