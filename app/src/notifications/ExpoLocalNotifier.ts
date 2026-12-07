import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { asReminderTap, type LocalNotifier, type LocalReminder, type NotificationPermission, type ReminderTap } from './LocalNotifier';

const CHANNEL = 'reminders';
let handlerSet = false;

const asPermission = (status: string): NotificationPermission =>
  status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';

/** Local notifications through expo-notifications, which Expo Go supports on Android (remote push it doesn't). */
export class ExpoLocalNotifier implements LocalNotifier {
  constructor() {
    if (!handlerSet) {
      handlerSet = true;
      // With the app open, a reminder still shows as a banner and in the list: quietly, with no badge.
      Notifications.setNotificationHandler({
        handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
      });
    }
  }

  async permission(): Promise<NotificationPermission> {
    return asPermission((await Notifications.getPermissionsAsync()).status);
  }

  async requestPermission(): Promise<NotificationPermission> {
    await this.channel();
    return asPermission((await Notifications.requestPermissionsAsync()).status);
  }

  async replaceAll(reminders: LocalReminder[]): Promise<void> {
    await this.channel();
    await Notifications.cancelAllScheduledNotificationsAsync();
    for (const r of reminders) {
      await Notifications.scheduleNotificationAsync({
        identifier: r.id,
        content: { title: r.title, body: r.body, data: { ...r.tap } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
      });
    }
  }

  async cancelAll(): Promise<void> {
    await Notifications.cancelAllScheduledNotificationsAsync();
  }

  onTap(handler: (tap: ReminderTap) => void): () => void {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const tap = asReminderTap(response.notification.request.content.data);
      if (tap) handler(tap);
    });
    return () => subscription.remove();
  }

  async takeLaunchTap(): Promise<ReminderTap | null> {
    const response = await Notifications.getLastNotificationResponseAsync();
    if (!response) return null;
    await Notifications.clearLastNotificationResponseAsync();
    return asReminderTap(response.notification.request.content.data);
  }

  /** Android 8+ shows notifications only through a channel, and Android 13+ asks for permission only once one exists. */
  private async channel(): Promise<void> {
    if (Platform.OS !== 'android') return;
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Study reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
}
