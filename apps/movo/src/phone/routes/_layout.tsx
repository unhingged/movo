import { Stack } from 'expo-router';
import { LogBox, Platform, View } from 'react-native';
import { useSession } from '@/api/session';
import { Front } from '@/api/front';
import { Shell } from '@/shell';
import { useColours, useDark } from '@/look';
import { useInvited } from '../door/invited';
import { useBar, useSheet } from '../look';
import { Host } from '../player/Host';

/** A link that starts the app opens its sheet over the tabs, not alone under the clock. */
export const unstable_settings = { anchor: '(tabs)' };
// Whoever isn't signed in has no tabs, and the router says so on every start. It covers the buttons at the door while building
LogBox.ignoreLogs(['skipped the anchor "(tabs)"']);

export default function Root() { return <Shell><Screens /></Shell>; }

/** Whoever isn't signed in only gets to the door. Everything that covers the tabs is here: sheets and the player. The film itself lies over all of them (Host), because it goes on in a small window. */
function Screens() {
  const { base, now, moving } = useSession(), inside = !!base && !!now, bar = useBar(), sheet = useSheet(), c = useColours(), dark = useDark();
  // The home page underneath asks Android for a white clock
  const first = { gestureEnabled: false, ...(Platform.OS === 'android' && { statusBarStyle: dark ? 'light' as const : 'dark' as const }) };
  useInvited();
  // From one home to another every screen goes, so that nothing of the first is left on it (api/move.ts)
  if (moving) return <View style={{ flex: 1, backgroundColor: c.ground }} />;
  return (<>
    {/* The tabs aren't a page, they stand around the pages. And only a sheet lets something be seen of what it covers */}
    <Stack screenLayout={({ route, children }) => <Front rank={route.name === '(tabs)' ? 2 : 0} over={route.name.startsWith('sheet/')}>{children}</Front>} screenOptions={{ ...bar, headerShown: false }}>
      <Stack.Protected guard={inside}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="player" options={{ presentation: 'card', animation: 'fade', autoHideHomeIndicator: true, statusBarHidden: true, orientation: Platform.OS === 'ios' ? 'all' : 'default', gestureEnabled: false }} />
        <Stack.Screen name="sheet/ask" options={sheet()} />
        <Stack.Screen name="sheet/copy" options={sheet()} />
        <Stack.Screen name="sheet/episodes" options={sheet()} />
        <Stack.Screen name="sheet/request" options={sheet()} />
        <Stack.Screen name="sheet/filter" options={sheet()} />
        <Stack.Screen name="sheet/library" options={sheet()} />
        <Stack.Screen name="sheet/subtitles" options={sheet()} />
        <Stack.Screen name="sheet/person" options={sheet()} />
        <Stack.Screen name="sheet/connection" options={sheet()} />
        <Stack.Screen name="sheet/account" options={sheet()} />
        <Stack.Screen name="sheet/tv" options={sheet()} />
        <Stack.Screen name="sheet/outside" options={sheet()} />
        <Stack.Screen name="sheet/elsewhere" options={sheet()} />
        {/* An app for the store doesn't have these pages (metro.config.js). An empty list and not false, because the router would complain about that */}
        {__DEV__ ? <Stack.Screen name="kit" options={{ headerShown: true }} /> : []}
        {__DEV__ ? <Stack.Screen name="kit-player" options={{ headerShown: true, title: '' }} /> : []}
        <Stack.Screen name="picture" options={first} />
        <Stack.Screen name="welcome" options={first} />
      </Stack.Protected>
      <Stack.Protected guard={!inside}>
        <Stack.Screen name="door" />
        {/* Not "scan": without a page to begin with, the router takes the one with the shortest name, and that has to be the door */}
        <Stack.Screen name="camera" options={{ presentation: 'fullScreenModal', statusBarStyle: 'light' }} />
        <Stack.Screen name="sheet/no-mail" options={sheet()} />
      </Stack.Protected>
      {/* The ways out while movo doesn't answer. Whoever isn't signed in any more needs them too */}
      <Stack.Screen name="sheet/ways" options={sheet()} />
      {/* Only while building: what this device says about an address that doesn't answer */}
      {__DEV__ ? <Stack.Screen name="kit-net" options={{ headerShown: Platform.OS === 'ios', title: '' }} /> : []}
    </Stack>
    {inside && <Host />}
  </>);
}
