import { Stack } from 'expo-router';
import { useContext } from 'react';
import { Front } from '@/api/front';
import { DROID } from '@/kit/Droid';
import { Side } from '@/look';
import { useBar } from '../../../look';

export const unstable_settings = {
  anchor: 'index', requests: { anchor: 'requests' }, downloads: { anchor: 'downloads' }, library: { anchor: 'library' }, search: { anchor: 'search' },
};

/** Every tab has its own pile of screens, and all of them can show a title, a request or a person. So each tab stays where it was. On a tablet and on Android the pages draw their own bar (kit/Pad.tsx, kit/Droid.tsx). */
export default function Pile() {
  const beside = useContext(Side) > 0, bar = useBar();
  // A place from the side list is simply there, as another tab is. Only what is opened from it slides in
  return <Stack screenLayout={({ children }) => <Front>{children}</Front>} screenOptions={({ route }) => ({ /* Until a page says its name, the bar would show the name of its file */ title: '', ...bar, headerShown: !beside && !DROID, ...(beside ? { scrollEdgeEffects: { top: 'hidden', bottom: 'hidden' }, animation: (route.params as { place?: string } | undefined)?.place ? 'none' : 'default' } : {}), /* On Android a page that comes out of its cover is put there while that covers it (kit/grow.tsx) */ ...((route.params as { grew?: string } | undefined)?.grew ? { animation: 'none' as const } : {}) })} />;
}
