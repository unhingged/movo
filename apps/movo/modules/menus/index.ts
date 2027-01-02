import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType, ReactNode } from 'react';
import type { NativeSyntheticEvent, StyleProp, ViewStyle } from 'react-native';

/** One line of a menu. sign: one of Apple's own signs. */
export interface MenuLine { key: string; title: string; sub?: string; sign?: string; on?: boolean; danger?: boolean; off?: boolean }
export interface MenuViewProps {
  /** A line stands between the groups */
  groups: MenuLine[][];
  /** What VoiceOver says */
  label: string;
  dark: boolean;
  onPick: (e: NativeSyntheticEvent<{ key: string }>) => void;
  /** A finger lies on it, or the menu is open */
  onHeld: (e: NativeSyntheticEvent<{ on: boolean }>) => void;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}
/** The menu of an iPhone or iPad. It opens where it is pressed, and everything about it is the device's own. null: Android, an Apple TV, or an app that was built before this module. src/kit/Menu.tsx draws one there. */
export const MenuView: ComponentType<MenuViewProps> | null = requireOptionalNativeModule('Menus') ? requireNativeView<MenuViewProps>('Menus') : null;
