import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loginAs, NOW, setup, type Student } from "./helpers.js";

/** Evenings on weekdays and days at the weekend. NOW is Monday 2 November, 09:00 in Chicago. */
const WINDOWS = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  enabled: true,
  start: weekday === 0 || weekday === 6 ? "10:00" : "18:00",
  end: weekday === 0 || weekday === 6 ? "16:00" : "22:00",
}));
const SETTINGS = { timeZone: "America/Chicago", dailyLimitMinutes: 180, windows: WINDOWS };
const HOUR = 60 * 60 * 1000;

type Block = { id: string; itemId: string; startsAt: string; endsAt: string; state: string };
type Reminder = { id: string; kind: string; dueAt: string; notifyAt: string | null; held: string | null; blockId: string; itemTitle: string };

async function student(env = setup(), title = "Homework 2: UML") {
  const s = await env.newStudent();
  await s.put("/api/planner/settings", SETTINGS).expect(200);
  return { env, s, ...(await withItem(s, title)) };
}

/** An assignment due Friday that needs one study block, and that block (Monday 18:00–19:00 in Chicago). */
async function withItem(s: Student, title: string) {
  const item = (await s.post("/api/items", { kind: "assignment", title, dueAt: "2026-11-06T22:00:00.000Z", studyMinutes: 60 }).expect(201)).body;
  const block = ((await s.get("/api/schedule/overview").expect(200)).body.blocks as Block[]).find((b) => b.itemId === item.id)!;
  return { item, block };
}

const list = async (s: Student) => (await s.get("/api/reminders").expect(200)).body as { settings: object; schedule: Reminder[]; inbox: Reminder[] };
type Db = ReturnType<typeof setup>["db"];
const rows = (db: Db) =>
  db.prepare("SELECT id, kind, notify_at, cancelled_at FROM reminders ORDER BY kind, created_at, id").all() as {
    id: string;
    kind: string;
    notify_at: string | null;
    cancelled_at: string | null;
  }[];

describe("reminders follow the schedule (the Observer)", () => {
  it("accepting a block makes its start reminder and follow-up, without the app asking", async () => {
    const { env, s, block } = await student();
    expect(rows(env.db)).toEqual([]);
    await s.post(`/api/blocks/${block.id}/accept`).expect(204);
    expect(rows(env.db).map((r) => [r.kind, r.notify_at])).toEqual([
      ["follow_up", block.endsAt],
      ["start", block.startsAt],
    ]);
  });

  it("Accept all does the same", async () => {
    const { env, s, block } = await student();
    await s.post("/api/blocks/accept", { from: NOW.toISOString(), to: "2026-11-09T00:00:00Z" }).expect(200);
    expect(rows(env.db).map((r) => r.notify_at)).toEqual([block.endsAt, block.startsAt]);
  });

  it("gives a suggested block nothing, and a rejected block's reminders go", async () => {
    const { env, s, block } = await student();
    expect((await list(s)).schedule).toEqual([]);
    await s.post(`/api/blocks/${block.id}/accept`).expect(204);
    await s.post(`/api/blocks/${block.id}/reject`).expect(204);
    expect(rows(env.db)).toEqual([]);
    expect((await list(s)).schedule).toEqual([]);
  });

  it("moving a block moves its reminders, keeping their ids", async () => {
    const { env, s, block } = await student();
    await s.post(`/api/blocks/${block.id}/accept`).expect(204);
    const before = rows(env.db).map((r) => r.id);
    await s.post(`/api/blocks/${block.id}/move`, { startsAt: "2026-11-03T23:00:00.000Z" }).expect(204); // Tuesday 17:00
    expect(rows(env.db).map((r) => [r.id, r.notify_at])).toEqual([
      [before[0], "2026-11-04T00:00:00.000Z"],
      [before[1], "2026-11-03T23:00:00.000Z"],
    ]);
  });

  it("marking the item done removes its reminders", async () => {
    const { env, s, block, item } = await student();
    await s.post(`/api/blocks/${block.id}/accept`).expect(204);
    await s.put(`/api/items/${item.id}/status`, { status: "done" }).expect(200);
    expect(rows(env.db)).toEqual([]);
  });

  it("deleting the item removes its reminders", async () => {
    const { env, s, block, item } = await student();
    await s.post(`/api/blocks/${block.id}/accept`).expect(204);
    await s.del(`/api/items/${item.id}`).expect(204);
    expect(rows(env.db)).toEqual([]);
  });

  it("rebuilding again changes nothing", async () => {
    const { env, s, block } = await student();
    await s.post(`/api/blocks/${block.id}/accept`).expect(204);
    const before = env.db.prepare("SELECT * FROM reminders ORDER BY id").all();
    env.reminders.rebuild(env.accounts.findByToken(s.token)!);
    env.reminders.rebuild(env.accounts.findByToken(s.token)!);
    expect(env.db.prepare("SELECT * FROM reminders ORDER BY id").all()).toEqual(before);
  });

  it("the Schedule Manager knows nothing about reminders", () => {
    const source = readFileSync(new URL("../src/schedule/ScheduleService.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/reminder/i);
  });

  it("a reminder already shown, whose block then moves, is cancelled but still counts for its day", async () => {
    const { env, s, block } = await student();
    await s.post(`/api/blocks/${block.id}/accept`).expect(204);
    env.setClock(new Date(Date.parse(block.startsAt) + 5 * 60 * 1000)); // the start reminder has been shown
    const later = new Date(Date.parse(block.startsAt) + 2 * HOUR).toISOString();
    await s.post(`/api/blocks/${block.id}/move`, { startsAt: later }).expect(204);
    const all = rows(env.db);
    expect(all.filter((r) => r.cancelled_at !== null).map((r) => [r.kind, r.notify_at])).toEqual([["start", block.startsAt]]);
    expect(all.filter((r) => r.cancelled_at === null).map((r) => [r.kind, r.notify_at])).toEqual([
      ["follow_up", new Date(Date.parse(later) + HOUR).toISOString()],
      ["start", later],
    ]);
    expect((await list(s)).inbox).toEqual([]);
  });

  it("an earlier notification that day still counts after its block moved away", async () => {
    // Monday: four blocks shown, then the first moves to Tuesday. A fifth Monday block still waits in the inbox.
    const env = setup();
    const s = await env.newStudent();
    await s.put("/api/planner/settings", SETTINGS).expect(200);
    const sid = env.accounts.findByToken(s.token)!;
    const monday = ["2026-11-02T22:00:00.000Z", "2026-11-02T22:30:00.000Z", "2026-11-02T23:00:00.000Z", "2026-11-02T23:30:00.000Z"];
    env.db.prepare("INSERT INTO items (id, student_id, source, external_id, kind, title, due_at, created_at, updated_at) VALUES ('i', ?, 'manual', 'i', 'assignment', 'Essay', '2026-11-20T00:00:00Z', 'x', 'x')").run(sid);
    monday.forEach((at, n) => {
      env.db.prepare("INSERT INTO study_blocks VALUES (?, ?, 'i', ?, ?, 'accepted', 'x', 'x')").run(`b${n}`, sid, at, new Date(Date.parse(at) + 15 * 60 * 1000).toISOString());
    });
    env.reminders.rebuild(sid);
    expect(rows(env.db).filter((r) => r.kind === "start" && r.notify_at)).toHaveLength(4);
    env.setClock(new Date("2026-11-03T00:00:00.000Z")); // 18:00 Monday: all four starts shown
    env.db.prepare("UPDATE study_blocks SET starts_at = '2026-11-04T00:00:00.000Z', ends_at = '2026-11-04T00:15:00.000Z' WHERE id = 'b0'").run();
    env.db.prepare("INSERT INTO study_blocks VALUES ('b9', ?, 'i', '2026-11-03T01:00:00.000Z', '2026-11-03T01:15:00.000Z', 'accepted', 'x', 'x')").run(sid);
    env.reminders.rebuild(sid);
    const late = env.db.prepare("SELECT notify_at, held FROM reminders WHERE block_id = 'b9' AND kind = 'start'").get();
    expect(late).toEqual({ notify_at: null, held: "limit" });
  });
});

describe("GET /api/reminders", () => {
  it("gives the default settings, and what the phone should schedule", async () => {
    const { s, block, item } = await student();
    await s.post(`/api/blocks/${block.id}/accept`).expect(204);
    const body = await list(s);
    expect(body.settings).toEqual({ enabled: true, quietStart: "22:00", quietEnd: "08:00", maxPerDay: 4 });
    expect(body.schedule).toEqual([
      expect.objectContaining({ kind: "start", notifyAt: block.startsAt, itemId: item.id, itemTitle: "Homework 2: UML", blockIndex: 1, blockTotal: 1 }),
      expect.objectContaining({ kind: "follow_up", notifyAt: block.endsAt, blockId: block.id }),
    ]);
    expect(body.inbox).toEqual([]);
  });

  it("gives the phone only the next 14 days", async () => {
    const env = setup();
    const s = await env.newStudent();
    await s.put("/api/planner/settings", SETTINGS).expect(200);
    const far = (await s.post("/api/items", { kind: "assignment", title: "Far", dueAt: "2026-12-30T22:00:00.000Z", studyMinutes: 60 }).expect(201)).body;
    const block = ((await s.get("/api/schedule/overview").expect(200)).body.blocks as Block[]).find((b) => b.itemId === far.id)!;
    await s.post(`/api/blocks/${block.id}/move`, { startsAt: "2026-12-20T00:00:00.000Z" }).expect(204);
    expect((await list(s)).schedule).toEqual([]);
    env.setClock(new Date("2026-12-10T00:00:00.000Z"));
    expect((await list(s)).schedule).toHaveLength(2);
  });

  it("lists blocks accepted before reminders existed, on the first ask", async () => {
    const { env, s, block } = await student();
    await s.post(`/api/blocks/${block.id}/accept`).expect(204);
    env.db.prepare("DELETE FROM reminders").run();
    expect((await list(s)).schedule).toHaveLength(2);
  });
});

describe("the inbox", () => {
  it("shows the start reminder while the block is on, then the follow-up, until it is answered", async () => {
    const { env, s, block, item } = await student();
    await s.post(`/api/blocks/${block.id}/accept`).expect(204);
    env.setClock(new Date(block.startsAt));
    expect((await list(s)).inbox.map((r) => r.kind)).toEqual(["start"]);
    env.setClock(new Date(block.endsAt));
    const inbox = (await list(s)).inbox;
    expect(inbox.map((r) => r.kind)).toEqual(["follow_up"]);

    const answered = await s.post(`/api/reminders/${inbox[0]!.id}/answer`, { status: "in_progress" }).expect(200);
    expect(answered.body.item).toMatchObject({ id: item.id, status: "in_progress" });
    expect((await list(s)).inbox).toEqual([]);
  });

  it("drops a follow-up after 7 days, or when its item is done", async () => {
    const { env, s, block, item } = await student();
    await s.post(`/api/blocks/${block.id}/accept`).expect(204);
    env.setClock(new Date(Date.parse(block.endsAt) + 7 * 24 * HOUR - 1));
    expect((await list(s)).inbox.map((r) => r.kind)).toEqual(["follow_up"]);
    env.setClock(new Date(Date.parse(block.endsAt) + 7 * 24 * HOUR));
    expect((await list(s)).inbox).toEqual([]);

    env.setClock(new Date(block.endsAt));
    await s.put(`/api/items/${item.id}/status`, { status: "done" }).expect(200);
    expect((await list(s)).inbox).toEqual([]);
  });

  it("answering Done removes the item's later reminders", async () => {
    const env = setup();
    const s = await env.newStudent();
    await s.put("/api/planner/settings", SETTINGS).expect(200);
    const item = (await s.post("/api/items", { kind: "assignment", title: "Essay", dueAt: "2026-11-06T22:00:00.000Z", studyMinutes: 120 }).expect(201)).body;
    await s.post("/api/blocks/accept", { from: NOW.toISOString(), to: "2026-11-09T00:00:00Z" }).expect(200);
    const blocks = ((await s.get("/api/schedule/overview").expect(200)).body.blocks as Block[]).filter((b) => b.itemId === item.id);
    expect(blocks).toHaveLength(2);
    env.setClock(new Date(blocks[0]!.endsAt));
    const followUp = (await list(s)).inbox.find((r) => r.kind === "follow_up")!;
    await s.post(`/api/reminders/${followUp.id}/answer`, { status: "done" }).expect(200);
    const after = await list(s);
    expect(after.schedule).toEqual([]);
    expect(after.inbox).toEqual([]);
  });

  it("Dismiss takes a reminder out of the inbox", async () => {
    const { env, s, block } = await student();
    await s.post(`/api/blocks/${block.id}/accept`).expect(204);
    env.setClock(new Date(block.startsAt));
    const [start] = (await list(s)).inbox;
    await s.post(`/api/reminders/${start!.id}/dismiss`).expect(204);
    expect((await list(s)).inbox).toEqual([]);
  });

  it("shows reminders held back, and why", async () => {
    const { env, s } = await student();
    // Saturday 23:00-23:45 in Chicago: start reminder in quiet hours, pushed past the block's end.
    const sid = env.accounts.findByToken(s.token)!;
    const item = (await s.post("/api/items", { kind: "assignment", title: "Late", dueAt: "2026-11-10T22:00:00.000Z" }).expect(201)).body;
    env.db.prepare("INSERT INTO study_blocks VALUES ('late', ?, ?, '2026-11-08T05:00:00.000Z', '2026-11-08T05:45:00.000Z', 'accepted', 'x', 'x')").run(sid, item.id);
    await list(s); // planned while still to come
    env.setClock(new Date("2026-11-08T05:00:00.000Z"));
    const inbox = (await list(s)).inbox;
    expect(inbox).toEqual([expect.objectContaining({ kind: "start", notifyAt: null, held: "quiet", itemTitle: "Late" })]);
  });

  it("refuses to answer a start reminder, or one not yet due", async () => {
    const { env, s, block } = await student();
    await s.post(`/api/blocks/${block.id}/accept`).expect(204);
    const [start, followUp] = (await list(s)).schedule;
    await s.post(`/api/reminders/${followUp!.id}/answer`, { status: "done" }).expect(404);
    env.setClock(new Date(block.startsAt));
    const res = await s.post(`/api/reminders/${start!.id}/answer`, { status: "done" }).expect(400);
    expect(res.body.error).toBe("not_a_follow_up");
    await s.post(`/api/reminders/${start!.id}/answer`, { status: "maybe" }).expect(400);
  });
});

describe("reminder settings", () => {
  it("saves quiet hours and the switch, and rebuilds at once", async () => {
    const { s, block } = await student();
    await s.post(`/api/blocks/${block.id}/accept`).expect(204);
    // The block is 18:00-19:00 local: quiet hours 17:00-20:00 hold the start (pushed past its end) and move the follow-up to 20:00.
    expect(new Date(block.startsAt).toLocaleTimeString("en-GB", { timeZone: "America/Chicago", hour: "2-digit", minute: "2-digit" })).toBe("18:00");
    const saved = await s.put("/api/reminders/settings", { enabled: true, quietStart: "17:00", quietEnd: "20:00" }).expect(200);
    expect(saved.body.settings).toEqual({ enabled: true, quietStart: "17:00", quietEnd: "20:00", maxPerDay: 4 });
    const eight = new Date(Date.parse(block.startsAt) + 2 * HOUR).toISOString();
    expect((await list(s)).schedule.map((r) => [r.kind, r.notifyAt])).toEqual([["follow_up", eight]]);

    await s.put("/api/reminders/settings", { enabled: false, quietStart: "22:00", quietEnd: "08:00" }).expect(200);
    expect((await list(s)).schedule).toEqual([]);
  });

  it("refuses quiet hours that start when they end, or a malformed time", async () => {
    const { s } = await student();
    const same = await s.put("/api/reminders/settings", { enabled: true, quietStart: "22:00", quietEnd: "22:00" }).expect(400);
    expect(same.body.error).toBe("invalid_quiet_hours");
    await s.put("/api/reminders/settings", { enabled: true, quietStart: "25:00", quietEnd: "08:00" }).expect(400);
    await s.put("/api/reminders/settings", { enabled: "yes", quietStart: "22:00", quietEnd: "08:00" }).expect(400);
  });
});

describe("another student's reminders", () => {
  it("are invisible, and can't be answered or dismissed", async () => {
    const env = setup();
    const a = await student(env, "Maya's essay");
    await a.s.post(`/api/blocks/${a.block.id}/accept`).expect(204);
    const b = await env.newStudent();
    env.setClock(new Date(a.block.endsAt));
    const [followUp] = (await list(a.s)).inbox;

    expect(await list(b)).toMatchObject({ schedule: [], inbox: [] });
    await b.post(`/api/reminders/${followUp!.id}/answer`, { status: "done" }).expect(404);
    await b.post(`/api/reminders/${followUp!.id}/dismiss`).expect(404);
    expect((await list(a.s)).inbox).toHaveLength(1);
  });
});

describe("accounts", () => {
  it("a phone's reminders move with its blocks when it logs in to an existing account", async () => {
    const env = setup();
    env.login.users = { maya: "1" };
    const maya = await env.newStudent();
    expect((await loginAs(maya, "maya")).status).toBe(200);
    await maya.put("/api/planner/settings", SETTINGS).expect(200);

    const phone = await student(env, "Reading notes");
    await phone.s.post(`/api/blocks/${phone.block.id}/accept`).expect(204);
    const res = await loginAs(phone.s, "maya");
    expect(res.status).toBe(200);
    if (res.body.deviceToken) phone.s.useToken(res.body.deviceToken);

    const schedule = (await list(phone.s)).schedule;
    expect(schedule.map((r) => r.itemTitle)).toEqual(["Reading notes", "Reading notes"]);
    expect(env.db.prepare("SELECT COUNT(DISTINCT student_id) AS n FROM reminders").get()).toEqual({ n: 1 });
  });

  it("deleting the account deletes its reminders and settings", async () => {
    const { env, s, block } = await student();
    await s.post(`/api/blocks/${block.id}/accept`).expect(204);
    await s.put("/api/reminders/settings", { enabled: true, quietStart: "23:00", quietEnd: "07:00" }).expect(200);
    await s.del("/api/account").expect(204);
    expect(env.db.prepare("SELECT (SELECT COUNT(*) FROM reminders) + (SELECT COUNT(*) FROM reminder_settings) AS n").get()).toEqual({ n: 0 });
  });
});
