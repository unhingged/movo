import { useIsFocused, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { stage } from '../player/stage';

/**
 * /player?titleId=m-129, or with season and episode. from: seconds, otherwise where this person stopped. name: what to call it when movo can't open it.
 * The page itself is only black. The film lies over it (player/Host.tsx), so that it can go on in the small window when somebody leaves this page.
 */
export default function PlayerPage() {
  const { titleId = '', season, episode, from, name } = useLocalSearchParams<{ titleId: string; season?: string; episode?: string; from?: string; name?: string }>(), nav = useNavigation(), here = useIsFocused();
  useEffect(() => { const set = (o: object) => nav.setOptions(o); stage.page(set); return () => stage.page(null); }, [nav]);
  useEffect(() => {
    const number = (x?: string) => (x ? Number(x) : null);
    // Another page came over this one, a link or a message: the film makes room
    if (here) stage.open({ titleId, season: number(season), episode: number(episode), from: number(from) }, name); else stage.shrink();
  }, [here, titleId, season, episode, from, name]);
  useEffect(() => () => stage.left(), []);
  return <View style={{ flex: 1, backgroundColor: '#000' }} />;
}
