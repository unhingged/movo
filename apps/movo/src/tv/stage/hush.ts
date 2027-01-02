import { Platform } from 'react-native';
import { makeMutable, useAnimatedStyle } from 'react-native-reanimated';

/** How far everything around has stepped back for the piece of film at the top of Home: 0 not at all, 1 it is gone. */
export const hush = makeMutable(0);
/** An Apple TV passes over what nobody can see, and a press has to find it at once. */
export const FAINT = Platform.OS === 'android' ? 0 : 0.012;
/** For the sign of the menu and the rows. */
export const useHushed = () => useAnimatedStyle(() => ({ opacity: Math.max(FAINT, 1 - hush.value) }));
