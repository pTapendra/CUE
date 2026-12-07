import type { Db } from "../db.js";
import { DEFAULT_REMINDER_SETTINGS, type Held, type ReminderKind, type ReminderSettings } from "./plan.js";

/** A saved reminder. Each keeps its block's times and number, so it still reads right once the block is gone. */
export interface ReminderRow {
  id: string;
  blockId: string | null;
  itemId: string;
  kind: ReminderKind;
  dueAt: string;
  notifyAt: string | null;
  held: Held | null;
  blockStartsAt: string;
  blockEndsAt: string;
  blockIndex: number;
  blockTotal: number;
  answeredAt: string | null;
  dismissedAt: string | null;
  cancelledAt: string | null;
}

export type NewReminder = Omit<ReminderRow, "answeredAt" | "dismissedAt" | "cancelledAt">;

interface Row {
  id: string;
  block_id: string | null;
  item_id: string;
  kind: ReminderKind;
  due_at: string;
  notify_at: string | null;
  held: Held | null;
  block_starts_at: string;
  block_ends_at: string;
  block_index: number;
  block_total: number;
  answered_at: string | null;
  dismissed_at: string | null;
  cancelled_at: string | null;
}

const toReminder = (r: Row): ReminderRow => ({
  id: r.id,
  blockId: r.block_id,
  itemId: r.item_id,
  kind: r.kind,
  dueAt: r.due_at,
  notifyAt: r.notify_at,
  held: r.held,
  blockStartsAt: r.block_starts_at,
  blockEndsAt: r.block_ends_at,
  blockIndex: r.block_index,
  blockTotal: r.block_total,
  answeredAt: r.answered_at,
  dismissedAt: r.dismissed_at,
  cancelledAt: r.cancelled_at,
});

/** Data owned by the Reminder Service: the student's reminder settings and their reminders. */
export class ReminderRepository {
  constructor(private readonly db: Db) {}

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  settings(studentId: string): ReminderSettings {
    const row = this.db
      .prepare("SELECT enabled, quiet_start, quiet_end FROM reminder_settings WHERE student_id = ?")
      .get(studentId) as { enabled: number; quiet_start: number; quiet_end: number } | undefined;
    return row ? { enabled: row.enabled === 1, quietStart: row.quiet_start, quietEnd: row.quiet_end } : DEFAULT_REMINDER_SETTINGS;
  }

  saveSettings(studentId: string, s: ReminderSettings): void {
    this.db
      .prepare(
        `INSERT INTO reminder_settings (student_id, enabled, quiet_start, quiet_end) VALUES (?, ?, ?, ?)
         ON CONFLICT (student_id) DO UPDATE SET enabled = excluded.enabled, quiet_start = excluded.quiet_start, quiet_end = excluded.quiet_end`,
      )
      .run(studentId, s.enabled ? 1 : 0, s.quietStart, s.quietEnd);
  }

  /** The student's reminders that aren't cancelled. */
  live(studentId: string): ReminderRow[] {
    return (this.db.prepare("SELECT * FROM reminders WHERE student_id = ? AND cancelled_at IS NULL ORDER BY due_at, id").all(studentId) as Row[]).map(
      toReminder,
    );
  }

  find(studentId: string, id: string): ReminderRow | null {
    const row = this.db.prepare("SELECT * FROM reminders WHERE student_id = ? AND id = ?").get(studentId, id) as Row | undefined;
    return row ? toReminder(row) : null;
  }

  /** Notification times already past, cancelled ones included: they were shown, so they count toward their day. */
  notifiedBefore(studentId: string, now: string): string[] {
    return (
      this.db.prepare("SELECT notify_at FROM reminders WHERE student_id = ? AND notify_at IS NOT NULL AND notify_at <= ?").all(studentId, now) as {
        notify_at: string;
      }[]
    ).map((r) => r.notify_at);
  }

  insert(studentId: string, r: NewReminder, createdAt: string): void {
    this.db
      .prepare(
        `INSERT INTO reminders (id, student_id, block_id, item_id, kind, due_at, notify_at, held, block_starts_at, block_ends_at,
                                block_index, block_total, created_at)
         VALUES (@id, @studentId, @blockId, @itemId, @kind, @dueAt, @notifyAt, @held, @blockStartsAt, @blockEndsAt,
                 @blockIndex, @blockTotal, @createdAt)`,
      )
      .run({ ...r, studentId, createdAt });
  }

  delete(studentId: string, ids: string[]): void {
    const stmt = this.db.prepare("DELETE FROM reminders WHERE student_id = ? AND id = ?");
    for (const id of ids) stmt.run(studentId, id);
  }

  cancel(studentId: string, ids: string[], at: string): void {
    const stmt = this.db.prepare("UPDATE reminders SET cancelled_at = ? WHERE student_id = ? AND id = ?");
    for (const id of ids) stmt.run(at, studentId, id);
  }

  markAnswered(studentId: string, id: string, at: string): void {
    this.db.prepare("UPDATE reminders SET answered_at = ? WHERE student_id = ? AND id = ?").run(at, studentId, id);
  }

  markDismissed(studentId: string, id: string, at: string): void {
    this.db.prepare("UPDATE reminders SET dismissed_at = ? WHERE student_id = ? AND id = ?").run(at, studentId, id);
  }
}
