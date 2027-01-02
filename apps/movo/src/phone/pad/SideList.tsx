import { useNavigation, useRootNavigationState, useRouter } from 'expo-router';
import { CommonActions, TabActions, type NavigationState } from 'expo-router/react-navigation';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { runs, usePerson } from '@/api/client';
import { useNeeds } from '@/api/needs';
import { useWaits } from '@/api/waits';
import { Face, Press } from '@/kit';
import { CORNER, Icon, LIFT, SIZE, T, useColours, useDark, veil, type IconName } from '@/look';
import { Name } from '@/opening/Name';
import { tabsOf } from '@/phone/parts/tabs';

interface Place { id: string; tab: '(home)' | '(search)' | '(requests)' | '(library)' | '(downloads)'; screen: string; name: string; icon: IconName; n?: number }

/** The places of the web app, in its order. What only whoever runs movo sees lives in the pile of Downloads: that one is theirs alone. */
function usePlaces(): [main: Place[], manage: Place[]] {
  const me = usePerson(), boss = runs(me), { asked, downloads } = useWaits(), needs = useNeeds(), at = (id: string) => needs.filter((n) => n.id.startsWith(id)).length;
  const home: Place = { id: 'home', tab: '(home)', screen: 'index', name: 'Home', icon: 'home' }, search: Place = { id: 'search', tab: '(search)', screen: 'search', name: 'Search', icon: 'search' }, library: Place = { id: 'library', tab: '(library)', screen: 'library', name: 'Library', icon: 'library' };
  if (!boss) return [[home, search, ...(me.role === 'viewer' ? [] : [{ id: 'requests', tab: '(requests)', screen: 'requests', name: 'My requests', icon: 'requests' } as const]), library], []];
  return [
    [home, { id: 'overview', tab: '(downloads)', screen: 'overview', name: 'Overview', icon: 'gauge', n: needs.length }, search, { id: 'requests', tab: '(requests)', screen: 'requests', name: 'Requests', icon: 'requests', n: asked }, library],
    [{ id: 'downloads', tab: '(downloads)', screen: 'downloads', name: 'Downloads', icon: 'download', n: downloads - at('indexer-') }, { id: 'indexers', tab: '(downloads)', screen: 'indexers/index', name: 'Indexers', icon: 'indexers', n: at('indexer-') }, { id: 'people', tab: '(downloads)', screen: 'people/index', name: 'People', icon: 'people' },
      ...(me.role === 'owner' ? [{ id: 'server', tab: '(downloads)', screen: 'server', name: 'Server', icon: 'server' } as const] : []), { id: 'settings', tab: '(downloads)', screen: 'settings', name: 'Settings', icon: 'settings' }],
  ];
}

/** Pages that have no place of their own, and the one they belong to, as in the browser. */
const OF: Record<string, string> = { overview: 'overview', downloads: 'downloads', checks: 'downloads', 'indexers/index': 'indexers', 'indexers/[id]': 'indexers', 'people/index': 'people', 'people/[id]': 'people', server: 'server', settings: 'settings', health: 'settings', storage: 'settings', 'storage-all': 'settings', subtitles: 'settings', browser: 'settings' };
const TAB: Record<string, string> = { '(home)': 'home', '(search)': 'search', '(requests)': 'requests', '(library)': 'library', '(downloads)': 'downloads' };

/** The list at the side of a tablet, over the pages, so a picture at the top of one goes on behind it. narrow: the tablet stands, and the names are under their icons. */
export function SideList({ narrow, width, up }: { narrow: boolean; width: number; /** Where it begins: under the clock */ up: number }) {
  const [main, manage] = usePlaces(), me = usePerson(), router = useRouter(), nav = useNavigation(), c = useColours(), dark = useDark(), { bottom } = useSafeAreaInsets(), tabs = tabsOf(useRootNavigationState() as NavigationState | undefined), tab = tabs?.routes[tabs.index ?? 0], pile = (tab?.state?.routes ?? []) as { name: string }[];
  const now = [...pile].reverse().map((r) => OF[r.name]).find(Boolean) ?? TAB[tab?.name ?? '(home)'];
  // Every press opens the place at its beginning, as a link in the browser does. Nothing is left under it, so it has no way back
  const go = (p: Place) => {
    const own = tabs?.routes.find((r) => r.name === p.tab)?.state;
    if (!tabs?.key || !own?.key || own.stale !== false) { router.navigate(`/${p.tab}/${p.screen.replace(/\/?index$/, '')}` as never); return; }
    // The router ignores a pile that isn't described completely, so everything it knows about this one goes along. It gives the page a key by itself
    nav.dispatch({ ...CommonActions.reset({ ...own, index: 0, routes: [{ name: p.screen, params: { place: p.id } }], stale: false } as unknown as NavigationState), target: own.key });
    if (tab?.name !== p.tab) nav.dispatch({ ...TabActions.jumpTo(p.tab), target: tabs.key });
  };
  const one = (p: Place) => <One key={p.id} of={p} here={now === p.id} narrow={narrow} onPress={() => go(p)} />;
  return (
    <View accessibilityLabel="movo" style={{ position: 'absolute', left: 0, top: up, bottom: Math.max(10, bottom - 10), width, paddingLeft: 10 }}>
      {/* The glass of the device takes on a colour over a dark picture. This is the drawing's: white over what lies behind, out of focus */}
      <View style={{ flex: 1, borderRadius: CORNER.card(18), overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: c.glassEdge, boxShadow: LIFT.card[dark ? 'dark' : 'light'] }}>
        {Platform.OS === 'ios' && <BlurView intensity={55} tint={dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === 'ios' ? veil(c.raise, dark ? 0.72 : 0.78) : c.raise }]} />
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, paddingTop: narrow ? 18 : 22, paddingHorizontal: narrow ? 6 : 10, paddingBottom: 10, gap: narrow ? 4 : 2 }}>
          <View style={{ marginBottom: narrow ? 12 : 14, ...(narrow ? { alignItems: 'center' } : { marginLeft: 10 }) }}><Name high={narrow ? 23 : 28} /></View>
          {main.map(one)}
          {manage.length > 0 && (narrow ? <View style={{ height: 1, marginTop: 12, marginBottom: 8, marginHorizontal: 8, backgroundColor: c.sep }} /> : <T kind="tinyStrong" tone="label2" accessibilityRole="header" style={{ marginTop: 18, marginBottom: 5, marginHorizontal: 10 }}>Manage</T>)}
          {manage.map(one)}
          <View style={{ flexGrow: 1, minHeight: 14 }} />
          <Press label={`${me.name}, your account`} round={CORNER.card(10, narrow ? -6 : -10)} sink={0.98} onPress={() => router.push({ pathname: '/sheet/account', params: { what: 'me' } })}>
            <View style={{ minHeight: narrow ? 62 : 50, paddingHorizontal: 6, flexDirection: 'row', alignItems: 'center', justifyContent: narrow ? 'center' : 'flex-start', gap: 11 }}><Face of={me} size={30} />{!narrow && <T numberOfLines={1} maxFontSizeMultiplier={1.6} style={{ flexShrink: 1, fontSize: 16, lineHeight: 21, fontWeight: '500' }}>{me.name}</T>}</View>
          </Press>
        </ScrollView>
      </View>
    </View>
  );
}

function One({ of: { name, icon, n = 0 }, here, narrow, onPress }: { of: Place; here: boolean; narrow: boolean; onPress: () => void }) {
  const c = useColours(), badge = n > 0 && <View style={[{ minWidth: narrow ? 19 : 22, borderRadius: 99, paddingHorizontal: narrow ? 5 : 7, paddingVertical: narrow ? 0 : 1, backgroundColor: c.need, alignItems: 'center' }, narrow ? { position: 'absolute', top: 4, left: '50%', marginLeft: 6 } : { marginLeft: 'auto' }]}><T kind="tinyStrong" num maxFontSizeMultiplier={1.3} style={{ color: c.card, ...(narrow ? { fontSize: 12, lineHeight: 17 } : { lineHeight: 20 }) }}>{n}</T></View>;
  return (
    <Press role="tab" label={n > 0 ? `${name}, ${n} waiting` : name} state={{ selected: here }} round={CORNER.card(10, narrow ? -6 : -10)} sink={0.985} onPress={onPress}>
      {({ pressed }) => (
        <View style={{ minHeight: narrow ? 62 : 46, borderRadius: CORNER.card(10, narrow ? -6 : -10), backgroundColor: here ? c.fill2 : pressed ? c.fill : 'transparent', alignItems: 'center', ...(narrow ? { justifyContent: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 2 } : { flexDirection: 'row', gap: 11, paddingHorizontal: 10 }) }}>
          <Icon name={icon} size={narrow ? 23 : SIZE.icon} tone={here ? 'label' : 'label2'} />
          <T numberOfLines={narrow ? 1 : 2} center={narrow} adjustsFontSizeToFit={narrow} maxFontSizeMultiplier={narrow ? 1.2 : 1.6} style={{ flexShrink: 1, fontWeight: here ? '600' : '500', ...(narrow ? { fontSize: 12, lineHeight: 14, letterSpacing: -0.1 } : { fontSize: 16, lineHeight: 21 }) }}>{name}</T>
          {badge}
        </View>
      )}
    </Press>
  );
}
