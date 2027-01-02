import { SvgXml } from 'react-native-svg';

/** Ten seconds back, ten seconds on: the round arrow with the number in it. */
export const Ten = ({ back, size, color = '#fff' }: { back?: boolean; size: number; color?: string }) => (
  <SvgXml accessible={false} importantForAccessibility="no" width={size} height={size} color={color} xml={`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${back ? 'M12 4.5a8.5 8.5 0 1 1-8.5 8.5' : 'M12 4.5a8.5 8.5 0 1 0 8.5 8.5'}"/><path d="${back ? 'M14.9 1.6 12 4.5l2.9 2.9' : 'M9.1 1.6 12 4.5 9.1 7.4'}"/><path stroke-width="1.5" d="M8.3 11.4l1.8-1.3v5.9"/><rect stroke-width="1.5" x="12.5" y="10.1" width="3.7" height="5.9" rx="1.85"/></svg>`} />
);

/** Pause, filled like the sign for playing. */
export const Hold = ({ size, color = '#111316' }: { size: number; color?: string }) => (
  <SvgXml accessible={false} importantForAccessibility="no" width={size} height={size} color={color} xml={'<svg viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="2" width="7" height="20" rx="2"/><rect x="13" y="2" width="7" height="20" rx="2"/></svg>'} />
);
