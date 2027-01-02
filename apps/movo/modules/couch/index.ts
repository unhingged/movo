import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { NativeModule } from 'expo-modules-core';
import type { ComponentType, Ref } from 'react';
import type { ViewProps } from 'react-native';

export interface BackViewProps {
  ref?: Ref<{ heard: () => Promise<void> }>;
  /** The next press of Back comes here and doesn't close the page */
  on: boolean;
  /** It came. Without `heard()` within half a second the page closes all the same */
  onBack: () => void;
}
export interface FlyViewProps extends ViewProps {
  /** How far from its place it begins, to the right and down in points, and how large it is there */
  from: [number, number, number];
  /** How much of the way is done, in even steps of time */
  curve: readonly number[];
  ms: number;
  /** It is there */
  onLands: () => void;
}
declare class CouchModule extends NativeModule<{ onPreviews: (e: { on: boolean }) => void; /** An arrow went down and leads nowhere: x, y are -1, 0 or 1. ios/Arrows.swift */ onNowhere: (e: { x: number; y: number }) => void; /** Something else on this TV has begun to play, or has stopped */ onOthers: (e: { on: boolean }) => void }> {
  /** HDR gets onto the screen right now. Missing in an app that was built before it */
  hdr?: () => boolean;
  /** Everybody hears where the finger is on the remote's glass, as `pan` and `finger` (useTVEventHandler). Missing in an app that was built before it. ios/Finger.swift */
  finger?: (on: boolean) => void;
  /** Something else on this TV plays, and movo's small pieces stay silent then. Missing in an app that was built before it */
  others?: () => boolean;
  /** The sound of an expo-video player goes evenly to this loudness, in so many milliseconds. Missing in an app that was built before it. ios/Fade.swift */
  fade?: (player: object, to: number, ms: number) => void;
  /** FlyView is there. Missing in an app that was built before it */
  flies?: boolean;
  /** Whether previews may play by themselves (Settings, Accessibility, Motion) */
  previews: () => boolean;
}
/** What an Apple TV tells only its own apps. null: everywhere else, and in an app that was built before this. */
export const Couch = requireOptionalNativeModule<CouchModule>('Couch');
/** Lies in a page that was pushed, and gets Back before the TV does. ios/BackView.swift says when. */
export const BackView: ComponentType<BackViewProps> | null = Couch ? requireNativeView<BackViewProps>('Couch') : null;
/** What lies in it comes from another place and settles where it is, moved by tvOS itself. ios/FlyView.swift */
export const FlyView: ComponentType<FlyViewProps> | null = Couch?.flies ? requireNativeView<FlyViewProps>('Couch', 'FlyView') : null;
