# Start reminders and follow-ups (design)

Date: 2026-12-07
Status: **approved** 2026-12-07 (every (my call) item accepted as written; see section 15)
Requirements: R4 (start reminders and follow-up), N2 (at most 4 notifications a day, none in quiet hours)
Builds on: *Cue Architecture and Design* (P2, repo root PDF), the Planner (`2026-11-17-planner-design.md`) and the current code on `quiz-loop`.

Marked **(decided)** = given in the requirements, the request or the P2 design. Marked **(my call)** = a proposal in this document; check these while reading.

## 1. Intent

Cue's promise is "plans the work, **tells you when to start it**, and tests whether you know it." The Planner proposes study blocks and the student accepts them; nothing yet tells the student when an accepted block arrives. This adds the Reminder Service from P2 Table 1: a reminder when an accepted study block starts, and afterwards a question, "How did it go?", that sets the work's status. N2 keeps it from becoming noise, and an in-app inbox keeps a blocked or delayed notification from being lost (P2 §2.3 V).

## 2. Goals, non-goals, anti-goals

**Goals**
- A notification when an accepted study block starts. An item's first block is its start date, so its reminder says "Time to start". **(decided)**
- A follow-up when the block ends that opens a sheet with the four statuses: Not started, In progress, Done, Postponed. **(decided)**
- At most 4 notifications a day, and none in quiet hours. Quiet hours are 22:00–08:00 unless the student changes them. **(decided)**
- An inbox in the app with every reminder whose time has come, including those that were never notified. **(decided)**
- In Settings: quiet hours and a switch to turn reminders off. **(decided)**
- It works in Expo Go on Android. **(decided)**

**Non-goals**
- Remote push from the server. Expo Go on Android can't receive it (§4). **(decided)**
- Reminders for Canvas deadlines, exams or events themselves. Only accepted study blocks get reminders. **(my call)**
- A reminder a set time *before* a block. Reminders come when the block starts. **(my call)**
- Snooze. "Later" on the follow-up only leaves it in the inbox. **(my call)**
- Changing the plan from a follow-up answer. "Postponed" and "Not started" only set the status, and the Planner does with it what it does today. **(my call)**
- Sound, vibration patterns, or a badge on the app icon. **(my call)**

**Anti-goals** (would make it a failure even if it "works")
- **Nagging:** a reminder repeated, a follow-up asked twice, "you haven't…" messages, or any notification that isn't a reminder or a follow-up for a block the student accepted.
- A reminder for a rejected block, a block that no longer exists, a suggested (not accepted) block, or a block already past when it was accepted.
- More than 4 notifications in one of the student's days.
- Any notification in quiet hours.
- A reminder that is silently lost: every reminder held back by the limit or by quiet hours is in the inbox.
- Another student's reminders on this phone: after a log-out nothing of theirs is scheduled or shown.

## 3. Constraints

- **Expo Go (SDK 58), Android.** Only packages Expo Go ships, at the version in `expo/bundledNativeModules.json`: `expo-notifications` **`~58.1.7`**. The v58 docs recommend `~58.1.11`, but the rule is the bundled list. **(decided)**
- **Architecture (P2):** rules live on the server; the app reaches it only through the API; each subsystem owns its data through a repository. The Reminder Service reacts to schedule changes through the **Observer** pattern (§3.4 IV), without the Schedule Manager knowing reminders exist. Outside services sit behind an **Adapter** (§3.4 II). **(decided)**
- **Time:** the server stores UTC. Quiet hours and "a day" are the student's local wall-clock times in the time zone the Planner already keeps (`planner_settings.time_zone`). They must stay right across midnight and daylight-saving changes. **(decided)**
- **Privacy (P2 §2.1 V):** the only new personal data is quiet hours, the on/off switch, and which reminders were answered or dismissed. **(my call)**
- **Packages:** `npm ci`, never `npm install`, unless adding a package. When adding one, put back any platform entries npm drops from the lockfile. **(decided)**

## 4. Delivery: what Expo Go on Android can do (checked against the SDK 58 docs)

Source: `docs.expo.dev/versions/v58.0.0/sdk/notifications/` and `docs.expo.dev/push-notifications/what-you-need-to-know/`, read 2026-12-07.

| Question | What the docs say | What it means for Cue |
| --- | --- | --- |
| Remote push in Expo Go on Android | "unavailable in Expo Go on Android from SDK 53. A development build is required." Local notifications "remain available in Expo Go." | The server can't push. The app schedules **local** notifications from a list the server computes. |
| Scheduling | `scheduleNotificationAsync({ content, trigger, identifier? })` with a `DATE` trigger (`{ type: SchedulableTriggerInputTypes.DATE, date, channelId }`). `cancelScheduledNotificationAsync`, `cancelAllScheduledNotificationsAsync` and `getAllScheduledNotificationsAsync` exist. | Each reminder is scheduled at its exact instant (UTC), with the reminder's id as identifier. Re-syncing cancels Cue's notifications and schedules the current list. |
| Android 13+ permission | "This prompt will not appear until at least one notification channel is created." | The app creates its "Study reminders" channel before asking. |
| Exact timing | Exact times need `SCHEDULE_EXACT_ALARM` from Android 12. Android 14 denies it by default to new installs. Expo Go can't add native permissions. The default `delivery: 'bestEffort'` can be "deferred by minutes" on some phones. | A reminder may arrive a few minutes late. That's acceptable for a study block. The inbox has it at the right time. **(my call)** |
| Phone restarts | `RECEIVE_BOOT_COMPLETED` is "used to set up scheduled notifications when the device (re)starts." | Scheduled reminders survive a restart. |
| Force-stopped app | Force-stopped apps "must be manually reopened for notifications to start working." | Nothing fires until the student opens Cue again. The inbox then shows what was missed. |
| Taps | `addNotificationResponseReceivedListener`, and `useLastNotificationResponse()` for a tap that opened the app. Data rides in `content.data`. | A tap opens the block, or the follow-up sheet. The docs' own examples disagree on the exact name of the "last response" function, so the builder checks the installed package's types. **(decided)** |
| App in the foreground | Without a handler, a notification shows with a banner, in the list and with sound. The handler shape is `shouldShowBanner`/`shouldShowList`/`shouldPlaySound`/`shouldSetBadge`. | The app sets a handler: banner and list, no sound, no badge. **(my call)** |
| How many can be scheduled | Nothing stated for Android. | The app schedules only the next 14 days. Every app open and every schedule change re-syncs. **(my call)** |

## 5. Approaches considered

### Who decides and who delivers

| Approach | Trade-off | |
| --- | --- | --- |
| **The server's Reminder Service decides what and when (limit, quiet hours, priority) and keeps the list. The app schedules it locally and re-syncs.** | Rules stay on the server and are tested there. It works in Expo Go. The app must re-sync after every change, and a phone that never opens Cue keeps its last schedule. | **Chosen (decided)** |
| The server sends remote push through Expo's push service (P2's PushSender) | One source of timing. Not possible in Expo Go on Android (§4), and needs a development build. | Rejected for now. It stays the path if Cue moves to a development build (§12). |
| The app works out reminders from the blocks it already has | No new API. It breaks "rules on the server", and the limit couldn't be tested on the server. | Rejected |

### Kept or worked out on each read

| Approach | Trade-off | |
| --- | --- | --- |
| **Saved rows (`reminders`), rebuilt for the future whenever the schedule changes** | Remembers which notifications already went out today, so the 4-a-day count stays right when blocks change in the afternoon. Holds the inbox's answered and dismissed state. | **Chosen (my call)** |
| Worked out from accepted blocks on every read | Nothing to keep in step. It can't know what was already notified today, and nowhere holds "answered". | Rejected |

## 6. Data

Migration 9:

```sql
CREATE TABLE reminder_settings (
  student_id  TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  enabled     INTEGER NOT NULL DEFAULT 1,
  quiet_start INTEGER NOT NULL DEFAULT 1320,  -- minutes after local midnight: 22:00
  quiet_end   INTEGER NOT NULL DEFAULT 480    -- 08:00
);
CREATE TABLE reminders (
  id           TEXT PRIMARY KEY,
  student_id   TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  block_id     TEXT REFERENCES study_blocks(id) ON DELETE SET NULL,
  item_id      TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('start', 'follow_up')),
  due_at       TEXT NOT NULL,   -- when it is about: the block's start, or its end
  notify_at    TEXT,            -- when the phone shows it; NULL = inbox only
  held         TEXT CHECK (held IN ('quiet', 'limit', 'off')),  -- why notify_at is NULL
  block_starts_at TEXT NOT NULL,
  block_ends_at   TEXT NOT NULL,
  answered_at  TEXT,
  dismissed_at TEXT,
  cancelled_at TEXT,            -- its block changed or went after it was notified: kept only for the day's count
  created_at   TEXT NOT NULL
);
CREATE UNIQUE INDEX reminders_live ON reminders (block_id, kind) WHERE cancelled_at IS NULL;
CREATE INDEX reminders_by_student ON reminders (student_id, notify_at);
```

- With no saved row, settings are on, 22:00–08:00. **(decided)**
- Each row keeps its block's times (`block_starts_at`, `block_ends_at`), so the inbox and the follow-up sheet can say which block it was even after the block is gone. **(my call)**
- **Account switch:** a moved block's reminders are rebuilt for the account it moved to. The target account keeps its own reminder settings. **(my call)**
- **Delete all my data** removes everything (cascade).

## 7. Rules

### 7.1 Which reminders exist

For each **accepted** study block whose item isn't **Done**:

- **Start reminder:** due at the block's start. It exists only if the block hadn't started when the list was last rebuilt, so a block accepted after it started gets no start reminder. **(my call)**
- **Follow-up:** due at the block's end. It exists only if the block hadn't ended at the rebuild. **(decided: "afterwards")**

Suggested and rejected blocks, deleted items and Done items have none. **(decided)**

### 7.2 When each one notifies (N2)

Rebuilding works out a delivery time for each future reminder, in this order:

1. **Off:** if the student turned reminders off, every reminder is inbox only (`held = 'off'`). **(my call)** The inbox and follow-ups still work, quietly.
2. **Quiet hours:** a reminder due inside quiet hours moves to the moment they end. Quiet hours are `[quiet_start, quiet_end)` local time. They may cross midnight (22:00–08:00) or not (13:00–15:00). Start and end can't be equal. **(decided: "moves to when they end")**
   - A **start** reminder that would move to or past its block's **end** is pointless as a notification, so it becomes inbox only (`held = 'quiet'`). **(my call)**
3. **4 a day:** reminders are grouped by the **local date** of their delivery time. In each day, the notifications already shown that day are counted first: rows with a past `notify_at` on that date, cancelled ones included. The remaining places go in priority order:
   - **start reminders before follow-ups** **(my call: a start is what R4 is about; a follow-up waits well in the inbox)**
   - then the earlier delivery time
   - then the block id, so the order is stable

   Those that don't fit are inbox only (`held = 'limit'`). **(decided: "lowest-priority ones go to the inbox only")**
4. Reminders never move to another day to make room. That would turn a 16:00 reminder into a next-morning one, and the follow-up would come before the start. **(my call)**

**Time zones and daylight saving.** Every local time is changed to UTC with the Planner's `zonedTimeToUtc(localDate, time, zone)`, never by adding hours.
- "A day" is the local date. On the DST days it is 23 or 25 hours long.
- If quiet hours end at a local time that doesn't exist that day (spring forward), they end at the first moment after the gap.
- If quiet hours end at a time that happens twice (fall back), they end at the first one.

The builder checks what `zonedTimeToUtc` does in both cases and adds tests. **(my call)**

**A changed time zone.** When the phone's time zone changes, the app already saves it to the Planner. That re-plans and so rebuilds reminders (§8.1) in the new zone.

### 7.3 Rebuilding

The Reminder Service rebuilds a student's reminders:
- on every saved schedule change (the Observer, §8.1)
- when reminder settings are saved
- when the app asks for the list (§9)

Asking for the list also rebuilds so that blocks accepted before this feature get reminders on the first open, and so that nothing depends on an event that was missed. It's cheap: one student's accepted blocks.

A rebuild:
- **Future rows** (delivery time, or due time if inbox only, still ahead): deleted and made again from the current blocks and settings. Rows that are made again keep their ids (same block and kind), so the phone's scheduled notification is replaced, not doubled. **(my call)**
- **Past rows:** kept as they are.
  - If the block is now rejected or gone, or its times changed, the row is **cancelled**. It leaves the inbox, but still counts for that day's 4.
  - A moved block then gets new rows for its new times.

### 7.4 The inbox

The inbox lists, newest first, every reminder whose **due time** has passed and that isn't cancelled or dismissed. Notified ones and held ones show the same way. **(decided: "so a blocked notification isn't lost")**

- A **start** reminder stays until its block ends. After that, the follow-up replaces it. **(my call)**
- A **follow-up** stays until it is answered or dismissed, or its item is Done, or for 7 days. **(my call)**
- Each row says what it's about ("Time to start: Homework 2" / "How did it go? Homework 2") and when. A small "held back: quiet hours" or "held back: 4 a day" line says why a reminder wasn't notified. **(my call)**
- Tapping a row does what tapping the notification does. Each row also has **Dismiss**. **(my call)**
- Today's header has an inbox button with a count of live entries. There's no badge on the app icon and no dot anywhere else. **(my call)**
- When the inbox is empty it says "No reminders." and nothing more. **(my call)**

### 7.5 The follow-up

Tapping a follow-up (notification or inbox row) opens **"How did it go?"**:
- the item's title and course, and the block's day and times
- four buttons: Not started, In progress, Done, Postponed, with the item's current status marked
- **Later**, which closes the sheet and leaves the follow-up in the inbox

Choosing a status sets the **item's** status, as the status control does today (`PUT /items/:id/status`), and marks the follow-up answered. **(decided)**
- **Done** removes the item's later reminders at the next rebuild (§7.1), which follows at once from the status change.
- **Postponed** and **Not started** change nothing else.

A follow-up is asked once. If it's answered, a later block of the same item gets its own follow-up. **(my call)**

### 7.6 Notification text

The app writes the text from fields the server sends, so times are formatted like the rest of the app. **(my call)**

| Kind | Title | Body |
| --- | --- | --- |
| Start, block 1 of an item (its start date) | Time to start: *{item title}* | Study block 1 of {n}, {start}–{end} |
| Start, a later block | Study block: *{item title}* | Block {i} of {n}, {start}–{end} |
| Follow-up | How did it go? | *{item title}*: tap to set where it stands |

No course name, topic or score appears on the lock screen. **(my call)**

## 8. Server design

### 8.1 The Observer

`ScheduleService.onChange` is how the Planner re-plans. It isn't emitted for accepting blocks, Accept all, or the Planner's own `applyPlan`, because the Planner would re-plan its own writes. So **`ScheduleService` gains `onSaved(listener)`**: emitted after **every** saved change to a student's items or blocks, including those three. `onChange` stays as it is.

The Reminder Service subscribes in `index.ts` (and in `test/helpers.ts`):

```ts
schedule.onSaved((studentId) => reminders.rebuild(studentId));
```

`ScheduleService` never imports anything about reminders. **(decided: P2 §3.4 IV)**

### 8.2 Units

- **`reminders/plan.ts`** works out the reminders, with no database and no clock of its own: `planReminders({ blocks, settings, timeZone, now, alreadyNotified }) → PlannedReminder[]`. It holds every rule in §7.1–7.2, so the edge cases are tested here directly. **(my call)**
- **`reminders/ReminderRepository.ts`** owns `reminder_settings` and `reminders`.
- **`reminders/ReminderService.ts`**:
  - `rebuild(studentId)`, `list(studentId)` (the schedule and the inbox)
  - `settings(studentId)`, `saveSettings(studentId, s)`
  - `answer(studentId, id, status)`, `dismiss(studentId, id)`

  It reads blocks and items only through `ScheduleService` (a read-only snapshot of accepted blocks with their item's title, course, status, and "block i of n") and the time zone through `PlannerService.getSettings`. `answer` sets the status through `ScheduleService.setStatus`. **(decided: each subsystem owns its data)**
- `now` is injected, as in the Planner, so tests set the clock.

## 9. API

All are under `/api` with the device token. Every query is scoped to the student, and another student's reminder id answers **404**. **(decided)**

| Method and path | Body | Reply |
| --- | --- | --- |
| `GET /reminders` | | `{ settings, schedule, inbox }`, after a rebuild |
| `PUT /reminders/settings` | `{ enabled: boolean, quietStart: "HH:MM", quietEnd: "HH:MM" }` | `{ settings }`. `400 invalid_quiet_hours` when start = end or a time is malformed |
| `POST /reminders/:id/answer` | `{ status: "not_started" \| "in_progress" \| "done" \| "postponed" }` | `{ item }`. `400 not_a_follow_up` for a start reminder |
| `POST /reminders/:id/dismiss` | | `204` |

- **`settings`:** `{ enabled, quietStart, quietEnd, maxPerDay: 4 }`
- **`schedule`:** reminders to notify in the next 14 days, oldest first. Each is `{ id, kind, notifyAt, itemId, itemTitle, blockId, blockStartsAt, blockEndsAt, blockIndex, blockTotal }`. The list is empty when reminders are off.
- **`inbox`:** the §7.4 list. Each entry has the same fields, plus `dueAt`, `held` (`null` | `"quiet"` | `"limit"` | `"off"`), `itemStatus`, `courseName` and `answered`.

## 10. App

### 10.1 The adapter

`src/notifications/LocalNotifier.ts` is an interface, the app-side Adapter that P2's PushSender becomes:
- `permission(): 'granted' | 'denied' | 'undetermined'`
- `requestPermission()`
- `replaceAll(reminders)`
- `cancelAll()`
- `onTap(handler)`
- `lastTap()`

`ExpoLocalNotifier` implements it with `expo-notifications`:
- It creates the Android channel `reminders` ("Study reminders") before any permission request.
- It sets a foreground handler that shows a banner and a list entry, with no sound and no badge.
- It schedules `DATE` triggers with `identifier = reminder id` and `data = { reminderId, kind, blockId, itemId }`.

Tests use a `FakeLocalNotifier`. **(my call)**

### 10.2 Re-syncing (`useReminderSync`)

The app gets `GET /reminders` and calls `replaceAll(schedule)`:
- when the app starts or comes to the foreground
- after accepting one or all blocks, moving or rejecting a block, setting a status, saving the item, deleting it, confirming a Canvas sync, saving study times or reminder settings, and answering a follow-up

If permission isn't granted, or reminders are off, it only cancels. Syncs run one at a time, and a newer one replaces a waiting one. **(my call)** Logging out or deleting the account cancels everything before the session is cleared. **(decided: another student's data invisible)**

### 10.3 Permission

The first time the student accepts a block (one, or Accept all), and only if the phone hasn't been asked yet, Cue explains before the system prompt:

> **Reminders**
> Cue can remind you when a study block starts, and ask afterwards how it went. You can change this in Settings.
> [Not now] [Allow]

**Allow** shows the system prompt.

The phone remembers that it asked (AsyncStorage) and never asks on its own again. **(decided: "only when the student first accepts a block, with a short reason")** If the student refuses, everything else works and the inbox fills as usual. Settings shows *"Phone notifications are off for Cue."* with **Open phone settings** (`Linking.openSettings`). When the app next comes to the foreground with permission granted, it schedules. **(my call)**

### 10.4 Taps

- A **start reminder** opens Schedule on the block's day, with that block's sheet open. **(decided)**
- A **follow-up** opens the "How did it go?" sheet over the current screen. **(decided)**

A tap that launches the app is handled after the session loads. If the block is gone, a toast says *"This study block is no longer in your plan."* **(my call)**

### 10.5 Screens

- **Inbox** (a new screen from Today's header button): §7.4.
- **How did it go?** (a sheet): §7.5.
- **Settings → Reminders** (a new section between Study plan and Privacy):
  - a **Reminders** switch
  - **Quiet hours** "22:00–08:00", which opens two time pickers (the existing `@react-native-community/datetimepicker`) and doesn't allow start = end
  - the line *"At most 4 reminders a day. Those that don't fit wait in the inbox."*
  - the phone-permission line from §10.3, when it applies

  **(decided: quiet hours and the switch; my call: layout)**
- **What Cue keeps** gains: "Reminders: Cue keeps your quiet hours and which reminders you answered or dismissed."

## 11. Tests that must exist

**Server, `planReminders` (pure):**
- A start reminder and a follow-up for each accepted block. None for suggested, rejected or Done items' blocks.
- No start reminder for a block already started. A follow-up only while the block hasn't ended.
- Quiet hours:
  - a reminder at 22:00 exactly moves (start of the range is inside)
  - one at 08:00 exactly doesn't (end of the range is outside)
  - one at 23:30 moves to 08:00 the next local day
  - one at 01:00 moves to 08:00 the same day
  - quiet hours that don't cross midnight (13:00–15:00)
- A start reminder pushed to or past its block's end becomes inbox only (`quiet`).
- 4 a day:
  - 6 reminders in a day give 4 notified (all starts first) and 2 `limit`
  - a day that already had 3 notified gets only 1 more
  - cancelled-but-notified rows still count
  - the limit counts per **local** day: 23:30 and 00:30 local are different days, though the same UTC date, and the reverse
- Daylight saving, in `America/Chicago`:
  - quiet hours ending 08:00 on the spring-forward and fall-back days give the right UTC instants
  - the 4-a-day groups follow local dates across a 23-hour and a 25-hour day
  - a quiet end inside the spring-forward gap, and one in the repeated hour
- Another time zone (`Asia/Kolkata`, a half-hour offset) gives the right local day.
- Reminders off: everything is inbox only (`off`).

**Server, service and API:**
- **Observer:** accepting a block (one, and Accept all) creates its reminders without the API asking. Rejecting cancels them. Moving replaces them at the new times. Deleting the item removes them. A `ScheduleService` test proves it has no reminder import (it only emits).
- A past, notified reminder whose block is then moved is cancelled, still counts for its day, and leaves the inbox.
- Rebuilding twice gives the same ids and rows.
- `answer` sets the item's status. Done removes the item's later reminders. Answering a start reminder gives `400`.
- `dismiss` removes from the inbox.
- Inbox lifetimes: a start reminder disappears at block end, and a follow-up after 7 days or when its item is Done.
- Settings: defaults when nothing is saved, saving rebuilds, and start = end gives `400`.
- **Another student:** their reminders aren't listed, and `answer` or `dismiss` on their id gives `404`.
- Migration 9 on a version-8 database keeps all data. Account switch moves reminders with their blocks. Delete all removes them.

**App:**
- **Re-sync:** after accept, move, reject, status, sync confirm and app foreground, the fake notifier holds exactly the server's schedule (ids and times). After a block is rejected, its id is gone. With reminders off, or permission denied, nothing is scheduled.
- **Permission:** the explainer shows on the first accept only, and never on a later one. Not now means no system prompt. When refused, the inbox still lists reminders and Settings shows the phone-settings line.
- **Taps:** a start reminder opens the block's sheet. A follow-up opens "How did it go?". A tap for a gone block shows the toast.
- **Follow-up:** choosing Done calls answer and closes the sheet, the item shows Done, and the inbox entry is gone. Later leaves it.
- **Inbox:** rows, the held-back line, Dismiss, the count on Today's button, and "No reminders.".
- **Settings:** the switch, quiet-hours pickers that refuse start = end, and saving re-syncs.
- **Log-out** cancels everything.

## 12. P2 design document: what changes

1. **Figure 1 and §1 text:** the server no longer connects to "the push notification service". The Reminder Service gives the app its reminder list, and the phone shows them as local notifications.
2. **Table 1, Reminder Service:** "Decides when reminders and follow-ups are due; applies the four-a-day limit and quiet hours; keeps the in-app inbox. The phone app shows them as local notifications."
3. **Table 2, PushSender:** replaced by **LocalNotifier** in the app: from the app to the phone's notification system, with the reminder list from the Reminder Service through the API. It is the same Adapter role, moved to where Expo Go allows it.
4. **§2.1 III and §3.4 II (Adapter):** PushSender becomes LocalNotifier, on the app side.
5. **§2.2 (likely changes):** add "Notification delivery". Moving to a development build would let the server push remotely, and only the adapter changes.
6. **§3.3 and Figure 4:**
   - The Clock is the phone's, firing a reminder the app scheduled.
   - The Reminder Service checks quiet hours and the daily limit when it builds the list, not when sending.
   - A reminder in quiet hours moves to their end. One over the limit goes to the inbox only and isn't sent later.
7. **§3.4 IV (Observer):** as written, and add that the Reminder Service listens to a "saved" event that includes accepting blocks and the Planner's own changes.
8. **§2.3 V:** add that a force-stopped app shows nothing until opened, and that Android may deliver a few minutes late. The inbox covers both.

## 13. Build order (decided)

Each slice works end to end and passes tests, typecheck and lint before the next:

- **(a)** Server: migration 9, `planReminders`, repository, service, `onSaved` Observer, API.
- **(b)** App: `expo-notifications`, LocalNotifier, re-sync, permission explainer, inbox.
- **(c)** App: the "How did it go?" sheet and statuses, and taps.
- **(d)** App: Settings → Reminders, What Cue keeps, and the phone-settings line.

## 14. Left to the builder

- The exact name of the "last notification response" API in the installed `expo-notifications`, from its types.
- What `zonedTimeToUtc` does with gap and repeated local times, with tests pinning the behaviour §7.2 asks for.
- How Today's header fits the inbox button next to the existing buttons, in the existing style.

## 15. Changes made at approval

None. Approved on 2026-12-07:
- start reminders before follow-ups under the limit
- a start reminder pushed past its block's end by quiet hours goes to the inbox only, and nothing moves to another day
- saved reminder rows, so the day's count is right
- the off switch stops notifications only
- Postponed and Not started only set the status, and Done removes later reminders
- follow-ups stay in the inbox 7 days at most
- the lock screen shows the title and times only, with no course
- the phone holds a 14-day window, re-synced on open and on every change
- the permission explainer shows once, on the first accept
