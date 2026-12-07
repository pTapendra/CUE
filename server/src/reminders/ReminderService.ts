import { randomUUID } from "node:crypto";
import { localDateOf } from "../planner/time.js";
import type { Item, ItemStatus } from "../schedule/ScheduleRepository.js";
import { NotFoundError, type ScheduleService } from "../schedule/ScheduleService.js";
import { MAX_PER_DAY, planReminders, type Candidate, type Held, type ReminderKind, type ReminderSettings } from "./plan.js";
import type { NewReminder, ReminderRepository, ReminderRow } from "./ReminderRepository.js";

export class InvalidQuietHoursError extends Error {
  constructor() {
    super("Quiet hours must start and end at different times.");
    this.name = "InvalidQuietHoursError";
  }
}

export class NotAFollowUpError extends Error {
  constructor() {
    super("Only a follow-up asks how it went.");
    this.name = "NotAFollowUpError";
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** How far ahead the phone is given reminders to schedule. */
export const SCHEDULE_DAYS = 14;
/** How long an unanswered follow-up stays in the inbox. */
export const FOLLOW_UP_DAYS = 7;

export interface ReminderSettingsView {
  enabled: boolean;
  quietStart: string;
  quietEnd: string;
  maxPerDay: number;
}

export interface ReminderView {
  id: string;
  kind: ReminderKind;
  dueAt: string;
  notifyAt: string | null;
  held: Held | null;
  itemId: string;
  itemTitle: string;
  courseName: string | null;
  itemStatus: ItemStatus;
  blockId: string | null;
  blockStartsAt: string;
  blockEndsAt: string;
  blockIndex: number;
  blockTotal: number;
}

export interface ReminderList {
  settings: ReminderSettingsView;
  /** What the phone should have scheduled: reminders that notify in the next SCHEDULE_DAYS, soonest first. */
  schedule: ReminderView[];
  /** Reminders whose time has come and that still need the student, newest first. */
  inbox: ReminderView[];
}

export interface ReminderOptions {
  /** The student's time zone (the Planner's), or null before they have one. */
  timeZoneOf: (studentId: string) => string | null;
  now?: () => Date;
}

const toClock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const toMinutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const keyOf = (blockId: string | null, kind: ReminderKind) => `${blockId}:${kind}`;

/**
 * Reminder Service (R4, N2): keeps each student's start reminders and follow-ups for their accepted study blocks, and
 * the inbox. It learns about schedule changes as an observer (`schedule.onSaved(id => reminders.rebuild(id))`); the
 * Schedule Manager doesn't know it exists. The phone shows the reminders: see `list`.
 */
export class ReminderService {
  private readonly now: () => Date;

  constructor(
    private readonly repo: ReminderRepository,
    private readonly schedule: ScheduleService,
    private readonly opts: ReminderOptions,
  ) {
    this.now = opts.now ?? (() => new Date());
  }

  settings(studentId: string): ReminderSettingsView {
    const s = this.repo.settings(studentId);
    return { enabled: s.enabled, quietStart: toClock(s.quietStart), quietEnd: toClock(s.quietEnd), maxPerDay: MAX_PER_DAY };
  }

  saveSettings(studentId: string, s: { enabled: boolean; quietStart: string; quietEnd: string }): ReminderSettingsView {
    if (s.quietStart === s.quietEnd) throw new InvalidQuietHoursError();
    this.repo.saveSettings(studentId, { enabled: s.enabled, quietStart: toMinutes(s.quietStart), quietEnd: toMinutes(s.quietEnd) });
    this.rebuild(studentId);
    return this.settings(studentId);
  }

  /**
   * Brings the student's reminders in line with their accepted blocks and settings. Reminders already shown (or
   * already in the inbox) stay as they were, unless their block is gone or moved: then they are cancelled, still
   * counting toward their day's limit. Every reminder still to come is planned again, keeping its id.
   */
  rebuild(studentId: string): void {
    const now = this.now();
    const timeZone = this.opts.timeZoneOf(studentId);
    const settings = this.repo.settings(studentId);
    this.repo.transaction(() => {
      const accepted = new Map(this.schedule.acceptedBlocks(studentId).map((b) => [b.id, b]));
      const sameTimes = (r: ReminderRow) => {
        const b = r.blockId === null ? undefined : accepted.get(r.blockId);
        return b !== undefined && b.startsAt === r.blockStartsAt && b.endsAt === r.blockEndsAt;
      };
      const shown = new Map<string, ReminderRow>();
      const pending = new Map<string, ReminderRow>();
      const cancelled: string[] = [];
      for (const r of this.repo.live(studentId)) {
        const past = Date.parse(r.notifyAt ?? r.dueAt) <= now.getTime();
        if (!past) pending.set(keyOf(r.blockId, r.kind), r);
        else if (sameTimes(r)) shown.set(keyOf(r.blockId, r.kind), r);
        else cancelled.push(r.id);
      }
      this.repo.cancel(studentId, cancelled, now.toISOString());
      this.repo.delete(studentId, [...pending.values()].map((r) => r.id));
      if (timeZone === null) return;

      const candidates: Candidate[] = [];
      for (const b of accepted.values()) {
        if (b.itemStatus === "done") continue;
        for (const kind of ["start", "follow_up"] as const) {
          const key = keyOf(b.id, kind);
          if (shown.has(key)) continue;
          const dueAt = kind === "start" ? b.startsAt : b.endsAt;
          const before = pending.get(key);
          const stillToCome = Date.parse(dueAt) > now.getTime() || (before !== undefined && sameTimes(before));
          if (stillToCome) candidates.push({ blockId: b.id, kind, dueAt, blockEndsAt: b.endsAt });
        }
      }

      const alreadyNotified = new Map<string, number>();
      for (const at of this.repo.notifiedBefore(studentId, now.toISOString())) {
        const day = localDateOf(new Date(at), timeZone);
        alreadyNotified.set(day, (alreadyNotified.get(day) ?? 0) + 1);
      }

      for (const p of planReminders({ candidates, settings, timeZone, alreadyNotified })) {
        const b = accepted.get(p.blockId)!;
        const row: NewReminder = {
          id: pending.get(keyOf(p.blockId, p.kind))?.id ?? randomUUID(),
          blockId: b.id,
          itemId: b.itemId,
          kind: p.kind,
          dueAt: p.dueAt,
          notifyAt: p.notifyAt,
          held: p.held,
          blockStartsAt: b.startsAt,
          blockEndsAt: b.endsAt,
          blockIndex: b.index,
          blockTotal: b.total,
        };
        this.repo.insert(studentId, row, now.toISOString());
      }
    });
  }

  /** Rebuilds, then gives the settings, what the phone should schedule, and the inbox. */
  list(studentId: string): ReminderList {
    this.rebuild(studentId);
    const now = this.now().getTime();
    const rows = this.repo.live(studentId);
    const items = new Map<string, Item | null>();
    const itemOf = (id: string) => {
      if (!items.has(id)) items.set(id, this.schedule.findItem(studentId, id));
      return items.get(id)!;
    };
    const view = (r: ReminderRow): ReminderView => {
      const item = itemOf(r.itemId)!;
      return {
        id: r.id,
        kind: r.kind,
        dueAt: r.dueAt,
        notifyAt: r.notifyAt,
        held: r.held,
        itemId: r.itemId,
        itemTitle: item.title,
        courseName: item.courseName,
        itemStatus: item.status,
        blockId: r.blockId,
        blockStartsAt: r.blockStartsAt,
        blockEndsAt: r.blockEndsAt,
        blockIndex: r.blockIndex,
        blockTotal: r.blockTotal,
      };
    };

    const schedule = rows
      .filter((r) => r.notifyAt !== null && Date.parse(r.notifyAt) > now && Date.parse(r.notifyAt) <= now + SCHEDULE_DAYS * DAY_MS)
      .sort((a, b) => a.notifyAt!.localeCompare(b.notifyAt!) || a.id.localeCompare(b.id))
      .map(view);
    const inbox = rows
      .filter((r) => this.inInbox(r, now, itemOf(r.itemId)))
      .sort((a, b) => b.dueAt.localeCompare(a.dueAt) || a.id.localeCompare(b.id))
      .map(view);
    return { settings: this.settings(studentId), schedule, inbox };
  }

  /** Sets the item's status from a follow-up, and marks the follow-up answered. */
  answer(studentId: string, id: string, status: ItemStatus): Item {
    const r = this.due(studentId, id);
    if (r.kind !== "follow_up") throw new NotAFollowUpError();
    const item = this.schedule.setStatus(studentId, r.itemId, status);
    this.repo.markAnswered(studentId, id, this.now().toISOString());
    return item;
  }

  dismiss(studentId: string, id: string): void {
    this.due(studentId, id);
    this.repo.markDismissed(studentId, id, this.now().toISOString());
  }

  /**
   * In the inbox: its time has come, and it still needs the student. A start reminder until its block ends; a
   * follow-up until answered, its item is done, or FOLLOW_UP_DAYS have passed. Never once dismissed.
   */
  private inInbox(r: ReminderRow, now: number, item: Item | null): boolean {
    if (r.dismissedAt !== null || item === null || Date.parse(r.dueAt) > now) return false;
    if (r.kind === "start") return now < Date.parse(r.blockEndsAt);
    return r.answeredAt === null && item.status !== "done" && now < Date.parse(r.dueAt) + FOLLOW_UP_DAYS * DAY_MS;
  }

  /** The student's reminder whose time has come; anything else, another student's included, is not found. */
  private due(studentId: string, id: string): ReminderRow {
    const r = this.repo.find(studentId, id);
    if (!r || r.cancelledAt !== null || Date.parse(r.dueAt) > this.now().getTime()) throw new NotFoundError("Reminder");
    return r;
  }
}
