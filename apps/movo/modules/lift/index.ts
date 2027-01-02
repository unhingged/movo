import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType, ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

export interface LiftViewProps {
  /** How much longer its longer side gets, in units of the screen */
  more?: number;
  /** Or how large it gets. 1: as large as it is */
  grow?: number;
  /** So much shorter it is while it isn't chosen, half of it at its top and half at its bottom. Whoever draws it does that, and its edge of light goes along. An app that was built before this fades it where it is */
  less?: number;
  /** How far it goes */
  x?: number;
  y?: number;
  /** Of its corners */
  round?: number;
  /** With an edge of light, a shadow, and the lean and the light that follow the finger */
  lit?: boolean;
  /** Less motion: it doesn't lean, and it is large at once */
  still?: boolean;
  /** OK is held down */
  pressed?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}
const Native = requireOptionalNativeModule<{ waits?: (ms: number) => void }>('Lift');
/** Shows by itself when what it lies in has the focus of an Apple TV. ios/Lifted.swift says how. null: everywhere else, and in an app that was built before this. */
export const LiftView: ComponentType<LiftViewProps> | null = Native ? requireNativeView<LiftViewProps>('Lift') : null;
/** What gets the focus next has it at once, but comes up only after so long. Somebody who presses it before that, or goes on, waits for nothing. null: an app that was built before this, and everywhere else. */
export const waits: ((ms: number) => void) | null = Native?.waits ? (ms) => Native.waits!(ms) : null;
