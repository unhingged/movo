import { usePathname, type Href } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import type { ReactNode } from 'react';
import { runs, useMe } from '@/api/client';
import { useWaits } from '@/api/waits';
import { useHomeName } from '@/phone/door/home';
import { useTvAtTheDoor } from '@/phone/door/tv';
import { useClock } from '@/phone/find/room';
import { useWindowDimensions, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { DROID } from '@/kit/Droid';
import { Growth } from '@/kit';
import { useSaySide } from '@/kit/sayat';
import { First } from '@/phone/find/first';
import { Side, useColours, useDark, usePad } from '@/look';
import { useTrailing } from '@/player/trailing';
import { SideList } from '@/phone/pad/SideList';
import { Bar } from '@/phone/parts/Bar';
import { Inside } from '@/shell';

export default function Layout() { return <Inside><Behind><Tabs /></Behind></Inside>; }

/** Under a sheet and under the player nothing is there for a screen reader. An iPhone does this by itself, Android goes on reading what is covered. */
function Behind({ children }: { children: ReactNode }) {
  const covered = /^\/(sheet|player)\b/.test(usePathname());
  return DROID ? <View style={{ flex: 1 }} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>{children}</View> : children;
}

/** The device's own tabs: glass on an iPhone, with the search apart from the others. An Android phone has movo's own bar (parts/Bar.tsx), and a tablet has the side list of the web app instead, which lies over the pages: 236 wide, and 104 when it stands. */
function Tabs() {
  useClock();
  useTvAtTheDoor();
  useHomeName();
  const c = useColours(), dark = useDark(), /* A trailer fills the screen */ full = useTrailing('full'), { width, height } = useWindowDimensions(), insets = useSafeAreaInsets(), me = useMe().data?.person, boss = runs(me), pad = usePad(), { asked, downloads } = useWaits(), narrow = height > width || width < 1000, side = pad && me ? (narrow ? 104 : 236) : 0;
  useSaySide(side);
  const tabs = (
    <NativeTabs tintColor={c.label} minimizeBehavior="never" hidden={side > 0 || DROID || full} badgeBackgroundColor={/* The digits on it are always white on an iPhone, so in the dark it isn't the light amber */ dark ? '#b35c00' : c.need}>
      <NativeTabs.Trigger name="(home)" {...OWN}><NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label><NativeTabs.Trigger.Icon src={require('../../../../assets/tabs/home.png')} renderingMode="template" /></NativeTabs.Trigger>
      <NativeTabs.Trigger name="(requests)" {...OWN}><NativeTabs.Trigger.Label>Requests</NativeTabs.Trigger.Label><NativeTabs.Trigger.Icon src={require('../../../../assets/tabs/requests.png')} renderingMode="template" />{asked > 0 && <NativeTabs.Trigger.Badge>{String(asked)}</NativeTabs.Trigger.Badge>}</NativeTabs.Trigger>
      <NativeTabs.Trigger name="(downloads)" {...OWN} hidden={!boss}><NativeTabs.Trigger.Label>Downloads</NativeTabs.Trigger.Label><NativeTabs.Trigger.Icon src={require('../../../../assets/tabs/download.png')} renderingMode="template" />{downloads > 0 && <NativeTabs.Trigger.Badge>{String(downloads)}</NativeTabs.Trigger.Badge>}</NativeTabs.Trigger>
      <NativeTabs.Trigger name="(library)" {...OWN}><NativeTabs.Trigger.Label>Library</NativeTabs.Trigger.Label><NativeTabs.Trigger.Icon src={require('../../../../assets/tabs/library.png')} renderingMode="template" /></NativeTabs.Trigger>
      {/* The page comes first, with what was searched for lately. The keyboard comes when somebody presses the field. prominent: without it an iPhone puts the search in with the others then */}
      <NativeTabs.Trigger name="(search)" {...OWN} role="search" disableAutomaticSearchActivation prominent><NativeTabs.Trigger.Label>Search</NativeTabs.Trigger.Label><NativeTabs.Trigger.Icon src={require('../../../../assets/tabs/search.png')} renderingMode="template" /></NativeTabs.Trigger>
    </NativeTabs>
  );
  return (
    <Side.Provider value={side}>
      {/* The pages of an Android phone end at the bar under them, so for them there is nothing at the lower edge of the screen */}
      {DROID && !side ? <><SafeAreaInsetsContext.Provider value={{ ...insets, bottom: 0 }}><Growth look={looks}>{tabs}</Growth></SafeAreaInsetsContext.Provider>{!full && <Bar />}</> : DROID ? <Growth look={looks}>{tabs}</Growth> : tabs}
      {side > 0 && <SideList narrow={narrow} width={side} up={10 + Math.max(0, insets.top - 10)} />}
    </Side.Provider>
  );
}

/** What the page of a title shows first, for a cover that grows into it on Android (kit/grow.tsx). */
const looks = (to: Href) => <First to={to} />;

/** Every page says itself how far its list stands from the bars (kit/Page.tsx). Otherwise an iPhone pushes a picture at the top down by the height of the bar. */
const OWN = { disableAutomaticContentInsets: true };
