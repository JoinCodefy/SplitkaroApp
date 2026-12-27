import { Platform } from 'react-native';

export type BrowserNotificationPermissionState =
  | 'unsupported'
  | 'default'
  | 'granted'
  | 'denied';

export function getBrowserNotificationPermission(): BrowserNotificationPermissionState {
  if (
    Platform.OS !== 'web' ||
    typeof window === 'undefined' ||
    typeof Notification === 'undefined'
  ) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermissionState> {
  if (
    Platform.OS !== 'web' ||
    typeof window === 'undefined' ||
    typeof Notification === 'undefined'
  ) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showBrowserNotification(title: string, body: string, tag?: string): void {
  if (getBrowserNotificationPermission() !== 'granted') return;
  try {
    new Notification(title, {
      body,
      tag: tag ?? 'splitkaro-live-update',
      icon: '/favicon.ico',
    });
  } catch {
    // Some mobile browsers require ServiceWorkerRegistration.showNotification instead of `new Notification`
  }
}
