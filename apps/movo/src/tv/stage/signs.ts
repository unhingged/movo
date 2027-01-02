import { Platform } from 'react-native';
import type { SignSize } from '@/phone/find/SmallSigns';
import { pt } from './pt';
import { TITLE } from './sizes';

/** Android's letters already stand lower in their line than Apple's. */
const S = TITLE.signs, down = Platform.OS === 'android' ? S.down - 0.75 : S.down;
/** The small signs of a title (phone/find/SmallSigns.tsx) in the size of a TV, the same on its page and at the top of Home. */
export const SMALL: SignSize = { letters: pt(S.letters), line: pt(S.line), edge: pt(S.edge), thin: pt(S.thin), round: pt(S.round), side: pt(S.side), between: pt(S.between), down: pt(down), most: 1.3 };
