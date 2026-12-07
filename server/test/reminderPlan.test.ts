import { describe, expect, it } from "vitest";
import { zonedTimeToUtc } from "../src/planner/time.js";
import { DEFAULT_REMINDER_SETTINGS, planReminders, type Candidate, type ReminderSettings } from "../src/reminders/plan.js";

const CHICAGO = "America/Chicago";

/** A local wall-clock time ("2026-11-03 16:00") in a zone, as a UTC ISO string. */
const local = (when: string, zone = CHICAGO) => zonedTimeToUtc(when.slice(0, 10), when.slice(11), zone).toISOString();

/** One reminder of a block that lasts an hour from `start` (a follow-up is due an hour after `start`). */
function reminder(blockId: string, kind: Candidate["kind"], start: string, zone = CHICAGO): Candidate {
  const s = local(start, zone);
  const end = new Date(Date.parse(s) + 60 * 60 * 1000).toISOString();
  return { blockId, kind, dueAt: kind === "start" ? s : end, blockEndsAt: end };
}

function plan(candidates: Candidate[], opts: { settings?: Partial<ReminderSettings>; zone?: string; notified?: [string, number][] } = {}) {
  return planReminders({
    candidates,
    settings: { ...DEFAULT_REMINDER_SETTINGS, ...opts.settings },
    timeZone: opts.zone ?? CHICAGO,
    alreadyNotified: new Map(opts.notified ?? []),
  });
}

const notifyAtOf = (c: Candidate, opts?: Parameters<typeof plan>[1]) => plan([c], opts)[0]!.notifyAt;
/** Quiet hours that stay out of the way of a test about something else. */
const QUIET_AT_3AM = { quietStart: 3 * 60, quietEnd: 4 * 60 };

describe("quiet hours (22:00 to 08:00 unless changed)", () => {
  // A follow-up due at local `t` (its block started an hour earlier).
  const followUpAt = (t: string) => {
    const due = local(t);
    return { blockId: "b", kind: "follow_up" as const, dueAt: due, blockEndsAt: due };
  };

  it("holds a reminder at 22:00 exactly, and lets one at 21:59 through", () => {
    expect(notifyAtOf(followUpAt("2026-11-03 22:00"))).toBe(local("2026-11-04 08:00"));
    expect(notifyAtOf(followUpAt("2026-11-03 21:59"))).toBe(local("2026-11-03 21:59"));
  });

  it("lets a reminder at 08:00 exactly through, and moves one at 07:59 to 08:00", () => {
    expect(notifyAtOf(followUpAt("2026-11-04 08:00"))).toBe(local("2026-11-04 08:00"));
    expect(notifyAtOf(followUpAt("2026-11-04 07:59"))).toBe(local("2026-11-04 08:00"));
  });

  it("moves 23:30 to 08:00 the next local day, and 01:00 to 08:00 the same day", () => {
    expect(notifyAtOf(followUpAt("2026-11-03 23:30"))).toBe(local("2026-11-04 08:00"));
    expect(notifyAtOf(followUpAt("2026-11-04 01:00"))).toBe(local("2026-11-04 08:00"));
  });

  it("works with quiet hours that don't cross midnight", () => {
    const settings = { quietStart: 13 * 60, quietEnd: 15 * 60 };
    expect(notifyAtOf(followUpAt("2026-11-04 14:00"), { settings })).toBe(local("2026-11-04 15:00"));
    expect(notifyAtOf(followUpAt("2026-11-04 12:59"), { settings })).toBe(local("2026-11-04 12:59"));
    expect(notifyAtOf(followUpAt("2026-11-04 15:00"), { settings })).toBe(local("2026-11-04 15:00"));
    expect(notifyAtOf(followUpAt("2026-11-04 23:30"), { settings })).toBe(local("2026-11-04 23:30"));
  });

  it("moves a start reminder to the end of quiet hours while its block is still on", () => {
    // Block 07:00-09:00: the reminder moves to 08:00, an hour before it ends.
    const c = { blockId: "b", kind: "start" as const, dueAt: local("2026-11-04 07:00"), blockEndsAt: local("2026-11-04 09:00") };
    expect(plan([c])[0]).toMatchObject({ notifyAt: local("2026-11-04 08:00"), held: null });
  });

  it("puts a start reminder that quiet hours would push to or past its block's end in the inbox only", () => {
    expect(plan([reminder("b", "start", "2026-11-04 07:00")])[0]).toMatchObject({ notifyAt: null, held: "quiet" }); // ends 08:00
    expect(plan([reminder("b", "start", "2026-11-03 23:00")])[0]).toMatchObject({ notifyAt: null, held: "quiet" });
    // Its follow-up still comes, when quiet hours end.
    expect(plan([reminder("b", "follow_up", "2026-11-03 23:00")])[0]).toMatchObject({ notifyAt: local("2026-11-04 08:00"), held: null });
  });
});

describe("at most 4 a day", () => {
  /** Three blocks on 3 November: 6 reminders. */
  const busyDay = () =>
    ["16:00", "17:00", "18:00"].flatMap((t, i) => [reminder(`b${i}`, "start", `2026-11-03 ${t}`), reminder(`b${i}`, "follow_up", `2026-11-03 ${t}`)]);

  it("notifies the 3 starts and the earliest follow-up, and holds the other 2 for the inbox", () => {
    const out = plan(busyDay());
    const notified = out.filter((r) => r.notifyAt !== null);
    expect(notified.map((r) => `${r.blockId} ${r.kind}`).sort()).toEqual(["b0 follow_up", "b0 start", "b1 start", "b2 start"]);
    expect(out.filter((r) => r.held === "limit").map((r) => `${r.blockId} ${r.kind}`).sort()).toEqual(["b1 follow_up", "b2 follow_up"]);
  });

  it("counts what was already shown that day: after 3, only one more", () => {
    const out = plan(busyDay(), { notified: [["2026-11-03", 3]] });
    expect(out.filter((r) => r.notifyAt !== null).map((r) => `${r.blockId} ${r.kind}`)).toEqual(["b0 start"]);
  });

  it("gives a full day nothing more, and the next day its own 4", () => {
    const out = plan([...busyDay(), reminder("c", "start", "2026-11-04 16:00")], { notified: [["2026-11-03", 4]] });
    expect(out.filter((r) => r.notifyAt !== null).map((r) => r.blockId)).toEqual(["c"]);
  });

  it("never moves a reminder to another day to make room", () => {
    for (const r of plan(busyDay())) if (r.notifyAt) expect(r.notifyAt.slice(0, 10)).not.toBe("2026-11-05");
  });

  it("breaks ties by block, so the same input always gives the same answer", () => {
    const same = ["z", "y", "x", "w", "v"].map((id) => reminder(id, "start", "2026-11-03 16:00"));
    const out = plan(same);
    expect(out.filter((r) => r.held === "limit").map((r) => r.blockId)).toEqual(["z"]);
    expect(plan([...same].reverse())).toEqual(expect.arrayContaining(out));
  });

  it("counts by the student's local day: 23:30 and 00:30 are two days, though one UTC date", () => {
    const late = ["23:00", "23:10", "23:20", "23:30"].map((t, i) => reminder(`late${i}`, "start", `2026-11-03 ${t}`));
    const early = ["00:10", "00:30"].map((t, i) => reminder(`early${i}`, "start", `2026-11-04 ${t}`));
    for (const c of [...late, ...early]) expect(c.dueAt.slice(0, 10)).toBe("2026-11-04"); // all the same UTC date
    const out = plan([...late, ...early], { settings: QUIET_AT_3AM });
    expect(out.every((r) => r.notifyAt !== null)).toBe(true);
  });

  it("and the reverse: one local day across two UTC dates still gets 4", () => {
    const evening = ["17:00", "17:30", "18:00", "18:30", "19:00"].map((t, i) => reminder(`e${i}`, "start", `2026-11-03 ${t}`));
    expect(new Set(evening.map((c) => c.dueAt.slice(0, 10)))).toEqual(new Set(["2026-11-03", "2026-11-04"]));
    const out = plan(evening);
    expect(out.filter((r) => r.notifyAt !== null)).toHaveLength(4);
    expect(out.find((r) => r.held === "limit")!.blockId).toBe("e4");
  });
});

describe("daylight saving (America/Chicago)", () => {
  it("ends quiet hours at 08:00 local on the spring-forward day (CDT, UTC-5)", () => {
    const c = reminder("b", "follow_up", "2027-03-13 22:30"); // due 23:30 CST
    expect(notifyAtOf(c)).toBe("2027-03-14T13:00:00.000Z");
  });

  it("ends quiet hours at 08:00 local on the fall-back day (CST, UTC-6)", () => {
    const c = reminder("b", "follow_up", "2026-10-31 22:30"); // due 23:30 CDT
    expect(notifyAtOf(c)).toBe("2026-11-01T14:00:00.000Z");
  });

  it("ends quiet hours an hour later when their end is skipped by spring forward (02:30 → 03:30 CDT)", () => {
    const settings = { quietStart: 22 * 60, quietEnd: 2 * 60 + 30 };
    const c = reminder("b", "follow_up", "2027-03-14 00:00"); // due 01:00 CST
    expect(notifyAtOf(c, { settings })).toBe("2027-03-14T08:30:00.000Z");
  });

  it("ends quiet hours at the first 01:30 when fall back repeats it", () => {
    const settings = { quietStart: 22 * 60, quietEnd: 1 * 60 + 30 };
    const c = reminder("b", "follow_up", "2026-10-31 22:00"); // due 23:00 CDT
    expect(notifyAtOf(c, { settings })).toBe("2026-11-01T06:30:00.000Z"); // 01:30 CDT
  });

  it("counts the 23-hour day as one day: a fifth reminder that evening waits, the next morning's doesn't", () => {
    const day = ["09:00", "10:00", "11:00", "12:00", "21:00"].map((t, i) => reminder(`d${i}`, "start", `2027-03-14 ${t}`));
    const out = plan([...day, reminder("next", "start", "2027-03-15 09:00")]);
    expect(out.filter((r) => r.held === "limit").map((r) => r.blockId)).toEqual(["d4"]);
    expect(out.find((r) => r.blockId === "next")!.notifyAt).not.toBeNull();
  });

  it("counts the 25-hour day as one day too", () => {
    const day = ["09:00", "10:00", "11:00", "12:00", "21:00"].map((t, i) => reminder(`d${i}`, "start", `2026-11-01 ${t}`));
    expect(plan(day).filter((r) => r.held === "limit").map((r) => r.blockId)).toEqual(["d4"]);
  });
});

describe("other zones and settings", () => {
  it("uses the student's local day in a half-hour zone (Asia/Kolkata, UTC+5:30)", () => {
    const zone = "Asia/Kolkata";
    const evening = ["20:00", "20:30", "21:00", "21:30"].map((t, i) => reminder(`e${i}`, "start", `2026-11-02 ${t}`, zone));
    const midnight = reminder("m", "start", "2026-11-03 00:10", zone); // 18:40Z on 2 November
    expect(midnight.dueAt).toBe("2026-11-02T18:40:00.000Z");
    const out = plan([...evening, midnight], { zone, settings: QUIET_AT_3AM });
    expect(out.every((r) => r.notifyAt !== null)).toBe(true);
    expect(notifyAtOf(reminder("q", "follow_up", "2026-11-02 22:30", zone), { zone })).toBe(local("2026-11-03 08:00", zone));
  });

  it("puts everything in the inbox only when reminders are off", () => {
    const out = plan([reminder("b", "start", "2026-11-03 16:00"), reminder("b", "follow_up", "2026-11-03 16:00")], {
      settings: { enabled: false },
    });
    expect(out.map((r) => [r.notifyAt, r.held])).toEqual([
      [null, "off"],
      [null, "off"],
    ]);
  });
});
