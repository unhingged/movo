import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaFrame, useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';
import { shapeOf, turned, type Shape } from './shape';

export const ANDROID = Platform.OS === 'android';

/** How the edges were when it last lay, and when it last stood */
const seen: { lies?: EdgeInsets; stands?: EdgeInsets } = {};
/** After a turn the device says first how large the window is, and only later where the camera is now. Until then it is worked out, so that nothing is drawn in one place first and then in another. */
export function useShape(): Shape {
  const { width, height } = useWindowDimensions(), i = useSafeAreaInsets(), f = useSafeAreaFrame(), lies = width > height, way = lies ? 'lies' : 'stands', fits = f.width > f.height === lies;
  if (fits) seen[way] = i;
  return shapeOf(width, height, fits ? i : seen[way] ?? (ANDROID ? i : turned(i, lies)), ANDROID);
}
