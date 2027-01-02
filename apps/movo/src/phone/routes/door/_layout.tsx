import { Stack } from 'expo-router';
import { useBeginAt } from '@/dev';
import { Behind, Beside } from '../../door/Covers';
import { useBar } from '../../look';

export const unstable_settings = { anchor: 'index' };
/** On a tablet the covers stay at the left, and only the pages beside them change. What covers all of it, the camera and a sheet, is in the layout around this one. */
export default function Layout() {
  const bar = useBar();
  useBeginAt();
  return <Beside><Stack screenOptions={{ ...bar, title: '', headerTransparent: true, headerStyle: undefined }} screenLayout={({ route, children }) => <Behind first={route.name === 'index'}>{children}</Behind>} /></Beside>;
}
