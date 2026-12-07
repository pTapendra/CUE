import type { Reminder } from '../api/types';
import { timeLabel } from '../dates';

/**
 * What a reminder says, on the lock screen and in the inbox: the work's title and the block's times only, no
 * course. A block numbered 1 is the work's start date.
 */
export function reminderText(r: Pick<Reminder, 'kind' | 'itemTitle' | 'blockIndex' | 'blockTotal' | 'blockStartsAt' | 'blockEndsAt'>): {
  title: string;
  body: string;
} {
  if (r.kind === 'follow_up') return { title: 'How did it go?', body: `${r.itemTitle}: tap to set where it stands` };
  const times = `${timeLabel(new Date(r.blockStartsAt))}–${timeLabel(new Date(r.blockEndsAt))}`;
  if (r.blockIndex === 1) return { title: `Time to start: ${r.itemTitle}`, body: `Study block 1 of ${r.blockTotal}, ${times}` };
  return { title: `Study block: ${r.itemTitle}`, body: `Block ${r.blockIndex} of ${r.blockTotal}, ${times}` };
}

/** Why a reminder in the inbox wasn't a notification, if it wasn't. */
export function heldLabel(held: Reminder['held']): string | null {
  switch (held) {
    case 'quiet':
      return 'Held back: quiet hours';
    case 'limit':
      return 'Held back: 4 a day';
    case 'off':
      return 'Reminders are off';
    default:
      return null;
  }
}
