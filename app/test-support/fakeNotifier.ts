import type { LocalNotifier, LocalReminder, NotificationPermission, ReminderTap } from '../src/notifications/LocalNotifier';

/** The phone's notifications, in memory: what is scheduled, the permission, and taps a test can send. */
export function fakeNotifier(permission: NotificationPermission = 'granted') {
  const state = {
    permission,
    /** What the student answers to the phone's own prompt. */
    answer: 'granted' as NotificationPermission,
    scheduled: [] as LocalReminder[],
    requests: 0,
    cancels: 0,
    launchTap: null as ReminderTap | null,
  };
  const handlers = new Set<(tap: ReminderTap) => void>();
  const notifier: LocalNotifier = {
    permission: async () => state.permission,
    requestPermission: async () => {
      state.requests++;
      state.permission = state.answer;
      return state.permission;
    },
    replaceAll: async (reminders) => {
      state.scheduled = [...reminders];
    },
    cancelAll: async () => {
      state.cancels++;
      state.scheduled = [];
    },
    onTap: (handler) => {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    },
    takeLaunchTap: async () => {
      const tap = state.launchTap;
      state.launchTap = null;
      return tap;
    },
  };
  /** The student taps a notification while the app runs. */
  const tap = (t: ReminderTap) => handlers.forEach((h) => h(t));
  return { notifier, state, tap };
}
