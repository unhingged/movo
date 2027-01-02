import { QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, SplashScreen, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Opened, queries, useMe, useReach } from './api/client';
import { DEVICE } from './api/device';
import { ended } from './api/ended';
import { useLive } from './api/live';
import { lookFor } from './api/reach';
import { readSession, useSession } from './api/session';
import { useBeginAt } from './dev';
import { Known } from './faces/Known';
import { Toasts } from './kit';
import { useColours, useDark } from './look';
import { flow, tell, useFlow } from './lost/flow';
import { Note } from './lost/Note';
import { Sheets } from './lost/Sheets';
import { keepWhatWasHere, useLibraryAhead } from './lost/was';
import { Opening } from './opening/Opening';
import { sendPlaces } from './player/late';

void SplashScreen.preventAutoHideAsync();
void readSession();
keepWhatWasHere();

/** What is around every screen, on the phone and on the TV: the colours, the connection to movo, and short messages. Nothing is drawn before the device's safe was read. */
export function Shell({ children }: { children: ReactNode }) {
  const { read } = useSession(), c = useColours(), dark = useDark(), base = dark ? DarkTheme : DefaultTheme;
  if (!read) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: c.ground }}>
      <QueryClientProvider client={queries}>
        <ThemeProvider value={{ ...base, colors: { ...base.colors, background: c.ground, card: c.ground, text: c.label, primary: c.label, border: c.sep, notification: c.run } }}>
          <Connected />
          <Under>{children}</Under>
          {!DEVICE.tv && <StatusBar style="auto" />}
          <Opening />
          <Sheets />
          <Toasts />
        </ThemeProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

function Connected() {
  const reach = useReach(), { now, moving } = useSession();
  useLive();
  useEffect(() => { if (now && reach === 'here') void sendPlaces(); }, [now, reach]);
  return now && !moving ? <Known /> : null;
}

/** The pages, and the note over them. While movo looks for its server, or one of its own sheets lies on top, Android would go on reading what is covered. */
function Under({ children }: { children: ReactNode }) {
  const covered = useFlow((f) => f.waits || !!f.sheet);
  return Platform.OS === 'android' && !DEVICE.tv ? <View style={{ flex: 1 }} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>{children}<Note /></View> : <>{children}{!DEVICE.tv && <Note />}</>;
}

/** Around every screen that needs somebody. It waits until movo said who that is, so the screens inside can use usePerson(). Until then the opening lies over it, and when that takes long it says why (src/lost). */
export function Inside({ children }: { children: ReactNode }) {
  const { base, now, moving } = useSession(), me = useMe(!moving), c = useColours(), /* On the way to another home nobody has a sign-in, and that says nothing about this one */ gone = !moving && !!me.data && !me.data.person, waits = !me.data?.person;
  // The sign-in is over: this device was signed out somewhere else, or movo was set up anew
  useEffect(() => { if (gone) void ended(); }, [gone]);
  useEffect(() => { tell({ waits }); if (waits && !moving) lookFor(!!flow().to); return () => tell({ waits: false }); }, [waits, base, now, moving]);
  return waits ? <View style={{ flex: 1, backgroundColor: c.ground }} /> : <Opened value={me.data!.person}><Begin />{children}</Opened>;
}
const Begin = () => { useBeginAt(); useLibraryAhead(); return null; };
