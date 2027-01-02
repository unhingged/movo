import { useNavigation, useRootNavigationState } from 'expo-router';
import { StackActions, TabActions, type NavigationState } from 'expo-router/react-navigation';
import { useEffect, useRef, type ComponentRef } from 'react';
import { TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { runs, useMe } from '@/api/client';
import { useWaits } from '@/api/waits';
import { Press } from '@/kit';
import { again } from '@/kit/Droid';
import { useKeys } from '@/kit/keys';
import { Icon, T, TEXT, useColours, useDark, type IconName } from '@/look';
import { inBar, useInBar } from '@/phone/find/field';
import { tabsOf } from './tabs';

/* The bar at the bottom of an Android phone, with the numbers of prototype/demo/phone-more.css. On the first page of the search its field stands there, with the way back to where one came from. */

interface Place { tab: string; name: string; icon: IconName; n?: number }
let last = '(home)';

export function Bar() {
  const c = useColours(), nav = useNavigation(), me = useMe().data?.person, { asked, downloads } = useWaits(), { bottom } = useSafeAreaInsets(), keys = useKeys(), tabs = tabsOf(useRootNavigationState() as NavigationState | undefined), tab = tabs?.routes[tabs.index ?? 0], now = tab?.name ?? '(home)', pile = tab?.state;
  const all: Place[] = [{ tab: '(home)', name: 'Home', icon: 'home' }, { tab: '(requests)', name: 'Requests', icon: 'requests', n: asked }, ...(runs(me) ? [{ tab: '(downloads)', name: 'Downloads', icon: 'download', n: downloads } as const] : []), { tab: '(library)', name: 'Library', icon: 'library' }, { tab: '(search)', name: 'Search', icon: 'search' }];
  const field = now === '(search)' && (pile?.routes.length ?? 1) < 2, before = all.find((x) => x.tab === last) ?? all[0]!;
  useEffect(() => { if (now !== '(search)') last = now; }, [now]);
  // Every tab stays where it was. The one that is open goes back to its beginning, and there to its top
  const go = (to: string) => {
    if (to !== now) nav.dispatch({ ...TabActions.jumpTo(to), target: tabs?.key });
    else if (pile?.key && pile.routes.length > 1) nav.dispatch({ ...StackActions.popToTop(), target: pile.key });
    else again.go?.();
  };
  return (
    <View style={{ backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.sep, paddingHorizontal: 6, paddingBottom: bottom + (field ? keys : 0) }}>
      {field ? <View style={{ height: 66, flexDirection: 'row', alignItems: 'center' }}>
        <Press label={`Back to ${before.name}`} round={24} onPress={() => go(before.tab)}><View style={{ width: 56, height: 66, alignItems: 'center', justifyContent: 'center' }}><Icon name={before.icon} size={22} /></View></Press>
        <Find />
      </View> : <View accessibilityRole="tablist" style={{ height: 66, flexDirection: 'row' }}>{all.map((x) => <One key={x.tab} of={x} on={x.tab === now} onPress={() => go(x.tab)} />)}</View>}
    </View>
  );
}

function One({ of: { tab, name, icon, n = 0 }, on, onPress }: { of: Place; on: boolean; onPress: () => void }) {
  const c = useColours();
  return (
    <Press role="tab" label={n ? `${name}, ${n} new` : name} state={{ selected: on }} round={16} onPress={onPress} style={tab === '(search)' ? { width: 66 } : { flex: 1 }}>
      <View style={{ height: 66, alignItems: 'center', justifyContent: 'center' }}>
        {/* A view of its own: Android doesn't round a ground that comes later */}
        <View style={{ width: 52, height: 28, alignItems: 'center', justifyContent: 'center' }}>{on && <View style={{ position: 'absolute', inset: 0, borderRadius: 14, backgroundColor: c.fill2 }} />}<Icon name={icon} size={22} /></View>
        {/* The names grow a little with the text. At double size "Requests" was "Requ…" */}
        <T numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ marginTop: 3, fontSize: 12, lineHeight: 15, marginBottom: -1, fontWeight: '600', letterSpacing: 0 }}>{name}</T>
        {n > 0 && <View style={{ position: 'absolute', top: 3, left: '50%', marginLeft: 5, minWidth: 19, height: 19, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: c.need }}><T num maxFontSizeMultiplier={1} style={{ fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 0, color: c.card }}>{n}</T></View>}
      </View>
    </Press>
  );
}

function Find() {
  const c = useColours(), dark = useDark(), text = useInBar(), input = useRef<ComponentRef<typeof TextInput>>(null), hears = () => inBar.hears;
  useEffect(() => { inBar.input = { focus: () => input.current?.focus(), blur: () => input.current?.blur() }; return () => { inBar.input = null; }; }, []);
  return (
    <View style={{ flex: 1, height: 50, marginRight: 8, borderRadius: 25, paddingLeft: 20, paddingRight: 9, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.fill }}>
      <Icon name="search" size={21} />
      <TextInput ref={input} value={text} onChangeText={(to) => { inBar.set(to); hears()?.type(to); }} onSubmitEditing={() => hears()?.enter()} testID="Movies, series, people" accessibilityLabel="Search movies, series and people" placeholder="Movies, series, people" placeholderTextColor={c.label2} autoCapitalize="none" autoCorrect={false} spellCheck={false} returnKeyType="search" maxFontSizeMultiplier={1.5} keyboardAppearance={dark ? 'dark' : 'light'} selectionColor={c.focus} style={[TEXT.body, { lineHeight: undefined, flex: 1, height: 50, paddingVertical: 0, paddingHorizontal: 0, color: c.label }]} />
      {text !== '' && <Press label="Clear" round={22} onPress={() => { inBar.set(''); hears()?.clear(); input.current?.focus(); }}><View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={21} /></View></Press>}
    </View>
  );
}
