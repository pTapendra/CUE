// The Reminder Service's rules (R4, N2), with no database and no clock of their own: which reminders an accepted
// study block gets, and when each one may notify. See docs/superpowers/specs/2026-12-07-reminders-design.md §7.

import { addDays, localDateOf, localMinutesOf, zonedTimeToUtc } from "../planner/time.js";

/** At most this many notifications in one of the student's local days (N2). */
export const MAX_PER_DAY = 4;

export type ReminderKind = "start" | "follow_up";
/** Why a reminder is in the inbox only: quiet hours, the daily limit, or reminders turned off. */
export type Held = "quiet" | "limit" | "off";

export interface ReminderSettings {
  enabled: boolean;
  /** Minutes after local midnight. Quiet hours are [quietStart, quietEnd), and may cross midnight. */
  quietStart: number;
  quietEnd: number;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = { enabled: true, quietStart: 22 * 60, quietEnd: 8 * 60 };

/** One reminder to plan: a block and which of its two reminders. */
export interface Candidate {
  blockId: string;
  kind: ReminderKind;
  /** When it is about: the block's start, or its end. */
  dueAt: string;
  /** The block's end: a start reminder that can't notify before it is pointless. */
  blockEndsAt: string;
}

export interface Planned extends Candidate {
  /** When the phone shows it; null when it is in the inbox only. */
  notifyAt: string | null;
  held: Held | null;
}

export interface PlanInput {
  candidates: Candidate[];
  settings: ReminderSettings;
  timeZone: string;
  /** Notifications already shown, by local date ("2026-11-02" → 3), which count toward that day's limit. */
  alreadyNotified: Map<string, number>;
}

const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** True when the local wall-clock time of `instant` falls in quiet hours. */
export function inQuietHours(instant: Date, s: ReminderSettings, timeZone: string): boolean {
  const m = localMinutesOf(instant, timeZone);
  return s.quietStart < s.quietEnd ? m >= s.quietStart && m < s.quietEnd : m >= s.quietStart || m < s.quietEnd;
}

/**
 * The moment the quiet hours holding `instant` end. When they cross midnight and `instant` is before midnight, they
 * end the next local day. A local end time that a clock change skips lands an hour later; one it repeats, the first.
 */
export function quietHoursEnd(instant: Date, s: ReminderSettings, timeZone: string): Date {
  const date = localDateOf(instant, timeZone);
  const crossesMidnight = s.quietStart >= s.quietEnd;
  const endsTomorrow = crossesMidnight && localMinutesOf(instant, timeZone) >= s.quietStart;
  return zonedTimeToUtc(endsTomorrow ? addDays(date, 1) : date, hhmm(s.quietEnd), timeZone);
}

/**
 * When each reminder notifies, or why it is in the inbox only:
 *  1. reminders off: inbox only;
 *  2. in quiet hours: moved to their end, and a start reminder moved to or past its block's end is inbox only;
 *  3. at most MAX_PER_DAY a local day, counting those already shown; start reminders first, then the earlier,
 *     then by block. The rest are inbox only. Nothing moves to another day to make room.
 */
export function planReminders(input: PlanInput): Planned[] {
  const { settings, timeZone } = input;
  if (!settings.enabled) return input.candidates.map((c) => ({ ...c, notifyAt: null, held: "off" }));

  const out: Planned[] = [];
  const waiting: (Candidate & { at: Date })[] = [];
  for (const c of input.candidates) {
    const due = new Date(c.dueAt);
    const at = inQuietHours(due, settings, timeZone) ? quietHoursEnd(due, settings, timeZone) : due;
    if (c.kind === "start" && at.getTime() >= Date.parse(c.blockEndsAt)) out.push({ ...c, notifyAt: null, held: "quiet" });
    else waiting.push({ ...c, at });
  }

  const byDay = new Map<string, (Candidate & { at: Date })[]>();
  for (const w of waiting) {
    const day = localDateOf(w.at, timeZone);
    byDay.set(day, [...(byDay.get(day) ?? []), w]);
  }
  for (const [day, list] of byDay) {
    list.sort(
      (a, b) =>
        (a.kind === "start" ? 0 : 1) - (b.kind === "start" ? 0 : 1) ||
        a.at.getTime() - b.at.getTime() ||
        a.blockId.localeCompare(b.blockId),
    );
    let places = Math.max(0, MAX_PER_DAY - (input.alreadyNotified.get(day) ?? 0));
    for (const { at, ...c } of list) {
      if (places > 0) {
        places--;
        out.push({ ...c, notifyAt: at.toISOString(), held: null });
      } else {
        out.push({ ...c, notifyAt: null, held: "limit" });
      }
    }
  }
  return out;
}
