import type { ComponentRef, ReactNode, Ref } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';

export type Scroller = ComponentRef<typeof ScrollView>;
/** What a page of a phone or a tablet can be told: Page.tsx */
export interface PageProps {
  title: string;
  /** Buttons at the top right: <Tool icon="bell" label="Inbox" onPress={…} /> */
  tools?: ReactNode;
  /** The large title that shrinks into the bar. Off for a screen one step further in */
  large?: boolean;
  /** The screen has its own heading on a picture. It begins at the very top, under the bar */
  art?: boolean | /* Its place, but no picture: the arrow needs no ground of its own */ 'bare';
  /** With `art`, on a tablet: its bar says the title from the start, also over the picture */
  named?: boolean;
  /** On a tablet it stands in the bar in place of the title: the field of the search */
  field?: ReactNode;
  /** Pull to ask movo again. Not with `art` on an iPhone or iPad: there the pull makes the picture bigger, and the page hears what is new by itself */
  onRefresh?: () => Promise<unknown>;
  /** For posters and tables: the whole width of a tablet. Otherwise text stays readable, 640 wide in a wide phone and 816 on a tablet */
  wide?: boolean;
  /** With `wide`: as broad as it gets at most */
  most?: number;
  /** Stays at the bottom while the rest scrolls: the one button of the screen */
  foot?: ReactNode;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  scroller?: Ref<Scroller>;
  /** Something fills the screen, and nothing scrolls under it. Not on a tablet */
  still?: boolean;
  /** Lies behind everything and doesn't scroll, such as the light of a poster */
  behind?: ReactNode;
  children: ReactNode;
}
