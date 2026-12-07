# Plan: start reminders and follow-ups

Spec: `docs/superpowers/specs/2026-12-07-reminders-design.md` (approved 2026-12-07). Branch: `quiz-loop`.

Every slice ends with the server tests, the app tests, both typechecks and lint passing, one plain commit (or a few), and a push of `quiz-loop`. Nothing is merged into `main`.

## Slice (a): server Reminder Service, limits and API

1. **Migration 9** (`db.ts`): `reminder_settings` and `reminders`, as in spec §6. `LATEST = 9` in `test/migrations.test.ts`, plus a version-8 database upgraded without loss.
2. **`ScheduleService.onSaved`**, emitted by every saved change, including `acceptBlock`, `acceptBlocks` and `applyPlan`. The existing `emit` calls both lists, and the three quiet operations call only the saved list. Add `acceptedBlocks(studentId)`: accepted `BlockView`s plus the item's status, numbered as the week view numbers them.
3. **`src/reminders/plan.ts`:** `planReminders(input)`, pure, holding every rule in spec §7.1–7.2. Quiet-hours windows come from `zonedTimeToUtc`. The day is `localDateOf`.
4. **`src/reminders/ReminderRepository.ts`:** settings get and save; rows list, insert, delete-future, cancel, answer, dismiss; and the day's notified count.
5. **`src/reminders/ReminderService.ts`:** `rebuild`, `list` (schedule and inbox), `settings`, `saveSettings`, `answer`, `dismiss`. `now` is injected.
6. **Wiring** in `index.ts` and `test/helpers.ts`: `schedule.onSaved((id) => reminders.rebuild(id))`. The routes from spec §9 go in `api/app.ts`, with the `invalid_quiet_hours`, `not_a_follow_up` and 404 errors.
7. **Account switch:** after moving data, `markChanged` already emits, so the target account rebuilds. Add a check that the moved blocks' reminders appear for the target.
8. **Tests:**
   - `test/reminderPlan.test.ts`: the pure rules, quiet-hours edges, 4 a day, local days, DST in `America/Chicago`, `Asia/Kolkata`, and off
   - `test/reminders.test.ts`: the Observer, the API, inbox lifetimes, answer and dismiss, and another student's data
   - migrations, and account switch
9. **Spec note:** §7.2 says what `zonedTimeToUtc` does in a skipped hour (one hour later) and a repeated one (the first).

## Slice (b): app scheduling, permission and inbox

1. **Package:** add `expo-notifications@~58.1.7`, the version in `bundledNativeModules.json`, then check that the lockfile diff only adds lines.
2. **Adapter:** `src/notifications/LocalNotifier.ts` (the interface and `texts()` for spec §7.6), `ExpoLocalNotifier.ts`, and a `FakeLocalNotifier` in `test-support`. Jest mocks `expo-notifications`.
3. **API and fake server:** `api/client.ts` and `types.ts` get `reminders()`, `saveReminderSettings()`, `answerReminder()` and `dismissReminder()`. `fakeServer.ts` gets reminders state and routes.
4. **`useReminderSync`:** it re-syncs at start and on foreground, and is triggered after the schedule-changing actions (`useItemActions`, `useSchedule`, `useSyncReview`, `useStudyTimes`). One sync runs at a time. Log-out and delete cancel everything.
5. **Permission explainer:** on the first accept (one and Accept all), with "asked" remembered in AsyncStorage.
6. **Inbox screen** and the inbox button with its count in Today's header.
7. **Tests:** re-sync after each action, a rejected block's id gone, off and denied schedule nothing, the explainer once, Not now, the inbox when refused, log-out cancels, and the inbox rows, held line, dismiss, count and empty state.

## Slice (c): follow-up sheet, statuses and taps

1. The **FollowUpSheet** ("How did it go?"): the four statuses with the current one marked, and Later.
2. **Tap routing:** a start reminder opens Schedule on the block's day with its sheet open; a follow-up opens the sheet; a gone block shows a toast. Covers taps that arrive while the app runs and taps that open it.
3. **Tests:** Done answers and closes, the item shows Done, and the inbox entry is gone; Later leaves it; tap routing for both kinds; the gone-block toast.

## Slice (d): Settings

1. **Settings → Reminders:** the switch, quiet hours with two time pickers (start = end refused), the 4-a-day line, and the phone-permission line with Open phone settings.
2. **What Cue keeps:** the reminders line.
3. **Tests:** the switch, the pickers, saving re-syncs, and the permission line.

## Then

- The final report in `docs/reports/`, in the style of the last one, with the P2 changes from spec §12.
- What to retest on the phone.
