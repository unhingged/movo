import { requireOptionalNativeModule } from 'expo';

/** A picture with the name of its title in it, for a screen of 1920 by 1080. ios/Cover.swift draws it, src/shelf/cover.ts says how large. */
export interface Cover {
  /** Files on this device */
  back: string;
  /** null: the name is written */
  letters: string | null;
  /** The letters are dark and come in white */
  white: boolean;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Of the written name, and from one line to the next */
  size: number;
  line: number;
}
/** The folder that the app shares with its part on the Home Screen of an Apple TV. ios/HomeShelfModule.swift says more. */
interface HomeShelf {
  /** "file:///…/". null: built without that part */
  folder: string | null;
  /** The list that stands there now */
  list: () => string | null;
  /** Before new pictures come */
  open: () => void;
  /** How large the letters in this file are, without the empty room around them. null: there are none */
  letters: (file: string) => Promise<{ width: number; height: number } | null>;
  /** Draws one into the folder. An app that was built before this doesn't have it */
  cover?: (picture: string, cover: Cover) => Promise<void>;
  /** pictures: the names of the files that this list needs. All others go */
  show: (list: string, pictures: string[]) => void;
  /** Nothing of anybody is left when this comes back */
  clear: () => void;
  /** A moment more in the background, until leave() */
  stay: () => Promise<void>;
  leave: () => Promise<void>;
}
/** null: everywhere but on an Apple TV, and in an app that was built before this */
export const homeShelf = requireOptionalNativeModule<HomeShelf>('HomeShelf');
