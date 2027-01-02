import { Stack } from 'expo-router';
import { View } from 'react-native';
import { useSession } from '@/api/session';
import { useArrival } from '@/shelf/arrive';
import { useShelf } from '@/shelf/shelf';
import { Shell } from '@/shell';
import { useColours } from '@/look';
import { Fly } from '@/tv/door/Fly';
import { useGreets } from '@/tv/door/greet';
import { usePlaying } from '@/tv/play/now';

export default function Root() { return <Shell><Screens /></Shell>; }

/** First where movo is, then who watches, then everything else. Menu on the remote goes one screen back, and from the first one out of the app. */
function Screens() {
  const { base, now, seats, moving } = useSession(), c = useColours(), /* Whoever signs in is greeted before anything opens */ greets = useGreets(), inside = !!base && !!now && !greets;
  useShelf(!!usePlaying());
  useArrival(inside);
  // From one home to another every screen goes, so that nothing of the first is left on it (api/move.ts)
  if (moving) return <View style={{ flex: 1, backgroundColor: c.ground }} />;
  return (
    <><Stack screenOptions={{ headerShown: false, animation: 'fade', contentStyle: { backgroundColor: c.ground } }}>
      <Stack.Protected guard={inside}>
        <Stack.Screen name="(in)" />
      </Stack.Protected>
      <Stack.Protected guard={!!base && !now && seats.length > 0}><Stack.Screen name="who" /></Stack.Protected>
      {/* Gone as soon as somebody is let in: then the TV goes on by itself */}
      <Stack.Protected guard={!!base && !inside}><Stack.Screen name="pair" /></Stack.Protected>
      <Stack.Protected guard={!inside}><Stack.Screen name="find" /></Stack.Protected>
    </Stack><Fly /></>
  );
}
