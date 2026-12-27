import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

export function triggerHaptic(kind: 'light' | 'selection' | 'success' = 'light'): void {
  if (Platform.OS === 'web') return;
  try {
    if (kind === 'success') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else if (kind === 'selection') {
      void Haptics.selectionAsync();
    } else {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  } catch {
    // Ignore unsupported devices
  }
}
