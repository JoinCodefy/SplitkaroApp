import { Platform } from 'react-native';

export const SPLITKARO_BACKGROUND_SYNC_TASK = 'SPLITKARO_PERIODIC_SYNC';

/**
 * Registers opportunistic OS background sync on Android/iOS using expo-background-task.
 * Mobile OSes throttle background execution and do NOT guarantee a permanent JS process;
 * SplitKaro relies primarily on immediate foreground + NetInfo reconnect sync, with this
 * supported background task as a best-effort supplement when the OS permits.
 */
export async function registerSupportedBackgroundSync(
  syncCallback: () => Promise<void>,
): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false;
  }

  try {
    const TaskManager = await import('expo-task-manager');
    const BackgroundTask = await import('expo-background-task');

    if (!TaskManager.isTaskDefined(SPLITKARO_BACKGROUND_SYNC_TASK)) {
      TaskManager.defineTask(SPLITKARO_BACKGROUND_SYNC_TASK, async () => {
        try {
          await syncCallback();
          return BackgroundTask.BackgroundTaskResult.Success;
        } catch {
          return BackgroundTask.BackgroundTaskResult.Failed;
        }
      });
    }

    const status = await BackgroundTask.getStatusAsync();
    if (status === BackgroundTask.BackgroundTaskStatus.Restricted) {
      return false;
    }

    const isRegistered = await TaskManager.isTaskRegisteredAsync(SPLITKARO_BACKGROUND_SYNC_TASK);
    if (!isRegistered) {
      await BackgroundTask.registerTaskAsync(SPLITKARO_BACKGROUND_SYNC_TASK, {
        minimumInterval: 15,
      });
    }
    return true;
  } catch {
    // Graceful no-op in unsupported environments (e.g. Expo Go / simulators without background task)
    return false;
  }
}
