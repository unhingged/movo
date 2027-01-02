import Svg, { G, Path } from 'react-native-svg';
import { useColours, useDark } from '@/look';
import { INK, HEAD, NAME } from './drawing';

/** The written name with the head beside it, so high. It reads as "movo". */
export function Name({ high }: { high: number }) {
  const c = useColours(), ink = INK[useDark() ? 'dark' : 'light'], { x, y, size } = NAME.head;
  return (
    <Svg accessible accessibilityRole="header" accessibilityLabel="movo" width={(high * NAME.width) / NAME.height} height={high} viewBox={`0 0 ${NAME.width} ${NAME.height}`}>
      <G transform={`translate(${x} ${y}) scale(${size})`}><Path d={HEAD.left} fill={ink.fur} /><Path d={HEAD.right} fill={ink.fur} /><Path d={HEAD.nose} fill={c.label} /></G>
      <Path d={NAME.letters} fill={c.label} fillRule="evenodd" />
    </Svg>
  );
}
