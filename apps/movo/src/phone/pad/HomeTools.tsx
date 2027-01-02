import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useFilters } from '@/api/titles';
import { Button, Pick, Press } from '@/kit';
import { Icon, T, useColours, useLarge } from '@/look';
import { chosen, narrow, useNarrow } from '@/phone/find/narrow';

/** In the bar of Home on a tablet: a genre, the other filters, and the way to the search, which looks like the field it leads to. */
export function HomeTools() {
  const router = useRouter(), c = useColours(), large = useLarge(), by = useNarrow('all'), all = useFilters().data, n = chosen(by, all).filter(([k]) => k !== 'genre').length;
  return (
    <>
      <Pick label="Genre" items={[['', 'All genres'], ...(all?.genres ?? (by.genre ? [by.genre] : [])).map((g): [string, string] => [g, g])]} value={by.genre} onChange={(genre) => narrow('all', { genre })} />
      <Button icon="filter" label={n ? `Filters, ${n} chosen` : 'Filters'} onPress={() => router.push({ pathname: '/sheet/filter', params: { of: 'all' } })}>{n ? `Filters, ${n}` : 'Filters'}</Button>
      {/* With large text there is no room for it, and the list at the side leads there too */}
      {!large && <Press role="link" label="Search movies, series and people" round={22} onPress={() => router.navigate({ pathname: '/search', params: { type: String(Date.now()) } })} style={{ flexShrink: 1, width: 270 }}>
        {({ pressed }) => <View style={{ minHeight: 44, borderRadius: 22, paddingLeft: 13, paddingRight: 9, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: pressed ? c.fill2 : c.fill }}><Icon name="search" size={17} tone="label2" /><T tone="label2" numberOfLines={1} style={{ flexShrink: 1 }}>Movies, series, people</T></View>}
      </Press>}
    </>
  );
}
