import { useLocalSearchParams, useRouter } from 'expo-router';
import { Linking } from 'react-native';
import { useElsewhere } from '@/api/play';
import { Group, Row, Sheet, tries } from '@/kit';

/** What few people need: the same title in Jellyfin. Only for homes that have it too. */
export default function Elsewhere() {
  const { id = '', name = '' } = useLocalSearchParams<{ id: string; name: string }>(), router = useRouter(), link = useElsewhere(id, !!id);
  const open = () => { if (!link || !/^https?:/.test(link)) return; router.back(); tries(() => Linking.openURL(link), "Jellyfin couldn't be opened"); };
  return <Sheet title={name} cancel="Close"><Group><Row icon="open" title="Open in Jellyfin" sub="In the browser" disabled={!link} onPress={open} /></Group></Sheet>;
}
