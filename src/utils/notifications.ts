import Constants from 'expo-constants';
import {
  AndroidImportance,
  getExpoPushTokenAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';

export type NotificationPermissionState = 'unsupported' | 'default' | 'granted' | 'denied';

export interface RegisteredPushPayload {
  status: NotificationPermissionState;
  platform: 'web' | 'android' | 'ios';
  expoPushToken: string | null;
  webPushSubscription: Record<string, unknown> | null;
}

if (Platform.OS !== 'web') {
  setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getPushPermissionStatus(): Promise<NotificationPermissionState> {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    return Notification.permission;
  }

  try {
    const res = await getPermissionsAsync();
    if (res.granted) return 'granted';
    if (!res.canAskAgain) return 'denied';
    return 'default';
  } catch {
    return 'unsupported';
  }
}

export async function ensureWebServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (
    Platform.OS !== 'web' ||
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator)
  ) {
    return null;
  }

  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
    return reg;
  } catch {
    return null;
  }
}

export async function registerDeviceForPushNotifications(): Promise<RegisteredPushPayload> {
  const platform: 'web' | 'android' | 'ios' =
    Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';

  if (platform === 'web') {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return {
        status: 'unsupported',
        platform: 'web',
        expoPushToken: null,
        webPushSubscription: null,
      };
    }

    let permission: NotificationPermissionState = Notification.permission;
    if (permission === 'default') {
      try {
        permission = await Notification.requestPermission();
      } catch {
        permission = Notification.permission;
      }
    }

    if (permission !== 'granted') {
      return {
        status: permission,
        platform: 'web',
        expoPushToken: null,
        webPushSubscription: null,
      };
    }

    let webSub: Record<string, unknown> | null = null;
    const vapidPublicKey = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? '';
    const reg = await ensureWebServiceWorker();
    if (reg && 'pushManager' in reg && vapidPublicKey) {
      try {
        const existing = await reg.pushManager.getSubscription();
        const sub =
          existing ??
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
          }));
        webSub = sub.toJSON() as Record<string, unknown>;
      } catch {
        // Foreground notifications still work even if PushManager subscribe fails
      }
    }

    return {
      status: 'granted',
      platform: 'web',
      expoPushToken: null,
      webPushSubscription: webSub,
    };
  }

  try {
    if (platform === 'android') {
      await setNotificationChannelAsync('splitkaro-updates', {
        name: 'Expense & Group Updates',
        importance: AndroidImportance.HIGH,
        sound: 'default',
        vibrationPattern: [0, 200, 150, 200],
      });
    }

    const existingPerm = await getPermissionsAsync();
    let granted = existingPerm.granted;
    let canAskAgain = existingPerm.canAskAgain;

    if (!granted) {
      const asked = await requestPermissionsAsync();
      granted = asked.granted;
      canAskAgain = asked.canAskAgain;
    }

    if (!granted) {
      return {
        status: canAskAgain ? 'default' : 'denied',
        platform,
        expoPushToken: null,
        webPushSubscription: null,
      };
    }

    let expoToken: string | null = null;
    try {
      const projectId =
        process.env.EXPO_PUBLIC_EAS_PROJECT_ID?.trim() ||
        (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId ||
        Constants.easConfig?.projectId;
      const tokenRes = await getExpoPushTokenAsync(
        projectId ? { projectId } : undefined,
      );
      expoToken = tokenRes.data;
    } catch {
      // Simulator or missing EAS project ID: permission still granted for local alerts
    }

    return {
      status: 'granted',
      platform,
      expoPushToken: expoToken,
      webPushSubscription: null,
    };
  } catch {
    return {
      status: 'unsupported',
      platform,
      expoPushToken: null,
      webPushSubscription: null,
    };
  }
}

export async function showForegroundNotification(
  title: string,
  body: string,
  tag?: string,
  url?: string,
): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;

    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration('/');
        if (reg) {
          await reg.showNotification(title, {
            body,
            icon: '/favicon.ico',
            badge: '/favicon.ico',
            tag: tag ?? 'splitkaro-live',
            data: { url: url ?? '/' },
          });
          return;
        }
      } catch {
        // Fallback to direct Notification API
      }
    }

    try {
      new Notification(title, {
        body,
        icon: '/favicon.ico',
        tag: tag ?? 'splitkaro-live',
      });
    } catch {
      // Ignored where browser mandates ServiceWorker notifications only
    }
    return;
  }

  try {
    const status = await getPushPermissionStatus();
    if (status !== 'granted') return;
    await scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
        data: url ? { url } : {},
      },
      trigger: null,
    });
  } catch {
    // Ignore local scheduling errors
  }
}
