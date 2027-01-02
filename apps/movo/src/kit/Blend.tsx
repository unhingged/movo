import { LinearGradient, type LinearGradientProps } from 'expo-linear-gradient';
import { Platform, View } from 'react-native';
import { blend } from './gradient';

/**
 * One colour going over into another, up, down or sideways: LinearGradient with the same props.
 * On an iPhone or iPad the other one paints a picture as large as itself by hand, and paints it again whenever its page comes back or anything about the screen changes. The large ones on a picture took a quarter of a second, just when a page went back into its cover. This one is drawn by the graphics chip.
 */
export function Blend(p: LinearGradientProps) {
  if (Platform.OS !== 'ios' || Platform.isTV) return <LinearGradient {...p} />;
  const { colors, locations, start, end, style, ...rest } = p;
  return <View {...rest} style={[style, { experimental_backgroundImage: blend(colors, locations, start, end) }]} />;
}
