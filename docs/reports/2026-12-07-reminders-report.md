# Start reminders and follow-ups: final report

**Branch:** `quiz-loop`. The server slice is pushed. The three app slices and this report are committed on this computer only and **not pushed**, as asked. Nothing has been merged into `main`.
**Design:** `docs/superpowers/specs/2026-12-07-reminders-design.md` (approved; section 12 lists the P2 changes). **Plan:** `docs/superpowers/plans/2026-12-07-reminders.md`.
**Checks at the last commit:** 359 server tests and 406 app tests pass. Typecheck is clean (server and app), and lint shows only the 2 warnings that predate this work.

This feature delivers the middle of Cue's promise: it plans the work, *tells you when to start it*, and tests whether you know it. It covers requirement R4 (start reminders and a follow-up) and keeps N2 (at most 4 notifications a day, and quiet hours).

## What has been done

### 1. Reminders (R4)
- **A start reminder** when an accepted study block starts. An item's first block is its start date, so that reminder says "Time to start: *item*". A later block says "Study block: *item*".
- **A follow-up** when the block ends: "How did it go?".
- **Only for accepted blocks.** Suggested, rejected and gone blocks get nothing, nor does a block already past when it was accepted, nor a Done item.
- **Moving or rejecting a block** replaces or removes its reminders at once. A reminder never fires for a block that has moved or gone.
- **Lock-screen text** has the item's title and the block's times. No course name, topic or score appears.

### 2. Limits (N2)
- **At most 4 a day**, counted in the student's local day. Start reminders come before follow-ups, then the earliest. Reminders already shown that day count, even if their block was later cancelled.
- **Quiet hours**, 22:00–08:00 by default and changeable. A reminder due in quiet hours waits until they end. A start reminder that would only arrive after its block has ended goes to the inbox instead.
- **Midnight, time zones and daylight saving:** quiet hours may cross midnight. Times follow the time zone the Planner keeps. On the spring-forward night an end time that doesn't exist moves an hour later (02:30 → 03:30), and on the fall-back night a time that happens twice uses the first one.
- **Nothing is lost:** a reminder that is held back (quiet hours, the limit, or reminders off) still reaches the inbox, which says why.

### 3. Server: the Reminder Service
- **It decides what is sent and when.** It plans each student's reminders from their accepted blocks and settings, and keeps them as rows, so the day's count stays right.
- **Observer:** it listens to the schedule's new "saved" event. That event fires on every change that can move a reminder: accepting, moving or rejecting blocks, the Planner's own changes, item changes and a confirmed sync.
- **Rebuilding:** reminders already shown stay as they were. Future ones are made again from the current blocks and keep their ids, so the phone replaces a notification instead of doubling it.
- **API:**
  - `GET /api/reminders`: the settings, the next 14 days for the phone, and the inbox
  - `PUT /api/reminders/settings`: the switch and quiet hours (the same start and end is refused)
  - `POST /api/reminders/:id/answer`: sets the item's status from a follow-up
  - `POST /api/reminders/:id/dismiss`
- **Privacy:** another student's reminder answers "not found", like one not yet due.
- **Database:** migration 9 adds `reminder_settings` and `reminders`. Deleting an account removes them. When an account switch moves blocks, the old account's reminders are dropped and remade for the new one.

### 4. App: on the phone
- **Delivery:** the app schedules the server's list as local notifications (`expo-notifications` 58.1, the version Expo SDK 58 bundles). These work in Expo Go on Android, where remote push doesn't.
- **Re-sync:** the app updates the phone's notifications when it opens, when it comes back to the front, and after every change to blocks, items, study times, reminder settings or a confirmed sync. When the phone changes account (log out, log in to another, delete), it cancels everything first.
- **Permission:** the first time a block is accepted, a short card explains reminders ("Cue can remind you when a study block starts, and ask afterwards how it went…") with **Not now** and **Allow**. Only Allow shows the phone's own prompt, and the card is never shown again. Refusing doesn't stop anything else: reminders still reach the inbox.
- **Inbox:** a bell on Today's header shows how many are waiting. The inbox lists them newest first, with when, why any was held back, and **Dismiss**.
- **Taps:**
  - A start reminder opens Schedule on the block's day with its sheet open.
  - If the block is gone, a message says "This study block is no longer in your plan."
  - Taps work both while the app runs and when the tap opens it.
- **In the foreground**, a notification shows as a banner, with no sound and no badge.

### 5. App: "How did it go?"
- A follow-up, tapped from the notification or the inbox, opens a sheet with the item, its course, the block's day and times, and **Not started**, **In progress**, **Done** and **Postponed**, with the current status marked.
- Choosing one sets the item's status and takes the follow-up out of the inbox. **Done** also removes the item's later reminders.
- **Later** closes the sheet and leaves the follow-up in the inbox. Nothing asks again.
- A follow-up that was already answered says "This question has already been answered."

### 6. App: Settings → Reminders
- A section between Study plan and Privacy:
  - the **Reminders** switch
  - **Quiet hours** with two time pickers (the same start and end is refused)
  - the line "At most 4 reminders a day. Those that don't fit wait in the inbox."
- When the phone refuses notifications, it says "Phone notifications are off for Cue." with **Open phone settings**. After allowing them there, coming back to Cue schedules the reminders.
- **What Cue keeps** now says: "Cue keeps your quiet hours and which reminders you answered or dismissed."

### 7. Tests
- **Server, the rules (21 tests):**
  - the limit, and which reminders win it
  - quiet hours across midnight, in other time zones, and on both daylight-saving nights
  - a start reminder pushed past its block
  - reminders off
- **Server, the service and API (24 tests):**
  - moved, rejected and Done blocks
  - shown reminders kept and counted
  - answering sets the status
  - another student's reminders invisible
  - settings validation
  - account switch and delete
  - the "saved" event
- **App (24 tests):**
  - the phone holds exactly the planned reminders, and re-syncs after each kind of change
  - permission: refused, Not now, and Allow
  - logging out
  - the inbox
  - taps, including a tap that opened the app and a gone block
  - the follow-up sheet: Done, Later, the current status, already answered
  - Settings: the switch, quiet hours, refusing the same start and end, the permission line, and What Cue keeps

## What remains

### Before merging
1. **Push**, when you say so. Three app commits and this report are on this computer only.
2. **Phone retest.** See below.
3. **Server setup:** while fixing a broken install earlier, two platform files were put into `server/node_modules` by hand (checked against the lockfile). With the server stopped, run `npm ci` in `server` so the folder matches the lockfile exactly.
4. **Merge** `quiz-loop` into `main`, when you approve.

### What to retest on the phone
**Setup:**
- Restart the server, so migration 9 runs.
- Restart Expo with a clear cache (`npx expo start -c`), since `expo-notifications` was added.
- Use a block a few minutes ahead: **Move** a suggested block to start in 3 minutes and end in 5, then accept it.

**What to check:**
1. **First accept:** the "Reminders" card appears once. **Allow** shows the phone's prompt. Accepting another block never shows the card again.
2. **Start reminder:** it arrives at the block's start, maybe a few minutes late on Android. The text has no course name. Tapping it opens Schedule with that block's sheet.
3. **Follow-up:** it arrives at the block's end. Tapping it opens "How did it go?" with the current status marked.
   - **Done** sets the item to Done, and the inbox entry is gone.
   - Try **Later** on another follow-up: it stays in the inbox.
4. **App closed:** swipe Cue away (don't force-stop it), wait for a reminder, and tap it. Cue opens on the right block or sheet.
5. **Foreground:** with Cue open, a reminder shows as a banner with no sound.
6. **Move and reject:** move an accepted block after its reminder was scheduled. The reminder comes at the new time only. Reject one, and nothing comes.
7. **Quiet hours:** in Settings, set quiet hours to cover the next few minutes and add a block inside them. Nothing is shown. The inbox shows it, "Held back: quiet hours", and it is notified when quiet hours end (if the block hasn't ended).
8. **4 a day:** accept 3 short blocks today (6 reminders). The ones over 4 aren't shown, and the inbox has them as "Held back: 4 a day".
9. **Off switch:** turn Reminders off. Nothing is shown, and the inbox says "Reminders are off" for those that come due. Turn it back on, and the next ones are scheduled again.
10. **Refused permission:** on a fresh install, choose **Not now**, or deny the phone's prompt.
    - Settings shows "Phone notifications are off for Cue."
    - **Open phone settings** opens Cue's settings.
    - Allow notifications there and come back: reminders are scheduled.
11. **Account:** log out. No reminder for the old account appears afterwards.
12. **Android:** in the phone's settings for Expo Go, a channel "Study reminders" exists.
13. **What Cue keeps** shows the reminders line.

### Known limits (by design)
- **Delivery:** a force-stopped app shows no notification until it is opened again. Android may deliver a few minutes late, since exact alarms aren't available in Expo Go. The inbox covers both.
- **Scheduling window:** the phone holds the next 14 days. Each app open moves the window on.
- **Time zones:** times follow the time zone the Planner keeps, which the app updates from the phone. A reminder planned before a trip follows the new zone at the next app open.
- **By design, there is:**
  - no snooze
  - no sound, vibration pattern or app-icon badge
  - no repeat of a reminder or follow-up
  - "Postponed" and "Not started" change only the status

## P2 design document (*Cue Architecture and Design*): what needs updating

1. **Figure 1 and §1 text:** the server no longer connects to "the push notification service". The Reminder Service gives the app its reminder list, and the phone shows them as local notifications.
2. **Table 1, Reminder Service:** "Decides when reminders and follow-ups are due; applies the four-a-day limit and quiet hours; keeps the in-app inbox. The phone app shows them as local notifications."
3. **Table 2, PushSender:** replaced by **LocalNotifier** in the app. It goes from the app to the phone's notification system, using the reminder list the Reminder Service sends through the API. It keeps the same Adapter role, moved to where Expo Go allows it.
4. **§2.1 III and §3.4 II (Adapter):** PushSender becomes LocalNotifier, on the app side.
5. **§2.2 (likely changes):** add "Notification delivery". Moving to a development build would let the server push remotely, and only the adapter would change.
6. **§3.3 and Figure 4:**
   - The Clock is the phone's, firing a reminder the app scheduled.
   - The Reminder Service checks quiet hours and the daily limit when it builds the list, not when sending.
   - A reminder in quiet hours moves to their end. One over the limit goes to the inbox only and isn't sent later.
7. **§3.4 IV (Observer):** as written, and add that the Reminder Service listens to a "saved" event, which also fires when blocks are accepted and when the Planner makes its own changes.
8. **§2.3 V:** add that a force-stopped app shows nothing until opened, and that Android may deliver a few minutes late. The inbox covers both.
