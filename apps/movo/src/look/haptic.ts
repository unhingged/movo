import * as Haptics from 'expo-haptics';

/** A small touch back from the phone. A TV has nothing to feel, see haptic.tv.ts. */
export const haptic = {
  /** Something was switched or chosen */
  choose: () => void Haptics.selectionAsync().catch(() => {}),
  /** Something is done: approved, requested */
  done: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
  /** It didn't work */
  wrong: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}),
};
