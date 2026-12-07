import type { Reminder } from '../api/types';
import { dayLabel, sameDay, timeLabel } from '../dates';

/** When an inbox entry is about: "Today 18:00", or the day and time. */
export function inboxWhen(r: Pick<Reminder, 'dueAt'>, now: Date): string {
  const at = new Date(r.dueAt);
  return `${sameDay(at, now) ? 'Today' : dayLabel(at)} ${timeLabel(at)}`;
}
