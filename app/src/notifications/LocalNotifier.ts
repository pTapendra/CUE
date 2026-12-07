import type { ReminderKind } from '../api/types';

/** Whether Cue may show notifications on this phone. */
export type NotificationPermission = 'granted' | 'denied' | 'undetermined';

/** What a reminder notification carries, so a tap can open the right place. */
export interface ReminderTap {
  reminderId: string;
  kind: ReminderKind;
  itemId: string;
  blockId: string | null;
  blockStartsAt: string;
}

/** One notification for the phone to show at `at`. */
export interface LocalReminder {
  id: string;
  at: Date;
  title: string;
  body: string;
  tap: ReminderTap;
}

/**
 * The phone's notifications, behind one interface (P2's PushSender, moved into the app: Expo Go on Android can't
 * receive remote push, so the app shows the reminders the server plans as local notifications). Tests use a fake.
 */
export interface LocalNotifier {
  permission(): Promise<NotificationPermission>;
  /** Asks the student; on Android 13+ the notification channel is made first, or no prompt appears. */
  requestPermission(): Promise<NotificationPermission>;
  /** Cancels every notification Cue scheduled and schedules these instead. */
  replaceAll(reminders: LocalReminder[]): Promise<void>;
  cancelAll(): Promise<void>;
  /** Calls `handler` when the student taps a reminder while the app runs. Returns a function that stops it. */
  onTap(handler: (tap: ReminderTap) => void): () => void;
  /** The tap that opened the app, once: later calls give null. */
  takeLaunchTap(): Promise<ReminderTap | null>;
}

/** The tap data of a notification, if it is one of Cue's reminders. */
export function asReminderTap(data: unknown): ReminderTap | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (typeof d.reminderId !== 'string' || (d.kind !== 'start' && d.kind !== 'follow_up') || typeof d.itemId !== 'string') return null;
  return {
    reminderId: d.reminderId,
    kind: d.kind,
    itemId: d.itemId,
    blockId: typeof d.blockId === 'string' ? d.blockId : null,
    blockStartsAt: typeof d.blockStartsAt === 'string' ? d.blockStartsAt : '',
  };
}
