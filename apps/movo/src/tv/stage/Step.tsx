import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TVFocusGuideView, View, type StyleProp, type ViewStyle } from 'react-native';
import { pt } from './pt';
import { Way } from './Way';

/** Whether the focus is somewhere in this. Put { onFocus, onBlur } on a view around it. */
export function useWithin(tell?: (on: boolean) => void) {
  const [on, set] = useState(false), timer = useRef<ReturnType<typeof setTimeout>>(undefined), say = (x: boolean) => { clearTimeout(timer.current); set(x); tell?.(x); };
  useEffect(() => () => clearTimeout(timer.current), []);
  // From one thing in it to the next it is gone for a moment
  return { on, onFocus: () => say(true), onBlur: () => { clearTimeout(timer.current); timer.current = setTimeout(() => say(false), 60); } };
}

/**
 * A part of a page that begins somewhere else than the TV would think. The TV takes what is straight below. Here whoever comes from above gets to `to`: the episode where somebody stopped, for example.
 * Without `to` it is only a view. `up`: how far over the part the way in lies, in points of the drawing.
 */
export function Step({ to, up = 5, style, children }: { to: unknown; up?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { on, ...hear } = useWithin();
  return (
    <View collapsable={false} style={style} {...hear}>
      {children}
      <Way to={on ? null : to} style={{ position: 'absolute', left: pt(-40), right: pt(-40), top: pt(-up), height: pt(4) }} />
    </View>
  );
}

/** One of two columns beside each other. The TV looks straight to the side, where there may be nothing: whoever comes into the column gets to where they last were in it, or to its first. Both columns have to be equally high. */
export const Side = ({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) => <TVFocusGuideView autoFocus style={style}>{children}</TVFocusGuideView>;
