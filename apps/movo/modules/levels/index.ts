import { requireOptionalNativeModule } from 'expo';

/** Brightness and loudness while a film plays. ios/LevelsModule.swift and android/…/LevelsModule.kt say what a device lets an app do. */
interface Levels {
  /** Apple only: this screen shows HDR. Missing in an app that was built before it */
  hdr?: () => boolean;
  /** 0 to 1 */
  light: () => Promise<number>;
  setLight: (to: number) => Promise<void>;
  /** The screen as it was before the film */
  giveBack: () => Promise<void>;
  /** Android only: the loudness of films and music on this device */
  loud?: () => Promise<number>;
  /** Android only: something plays on this device just now, and that can be movo itself. Missing in an app that was built before it */
  others?: () => boolean;
  /** Android only: the sound of an expo-video player goes evenly to this loudness, in so many milliseconds. Missing in an app that was built before it */
  fade?: (player: object, to: number, ms: number) => void;
  setLoud?: (to: number) => Promise<void>;
}
/** null: an app that was built before this module, or an Apple TV */
export const levels = requireOptionalNativeModule<Levels>('Levels');
