# Developing Cue

This guide is for a developer who wants to change Cue. It explains where each part of the design lives in the code, how a request travels through it, and how to make the two most common kinds of change. To install and run Cue, start with the [README](README.md).

For the reasoning behind the design, read [Cue Architecture and Design.pdf](<Cue Architecture and Design.pdf>) (our P2 document). Each feature also has a design spec in [docs/superpowers/specs](docs/superpowers/specs) and an implementation plan in [docs/superpowers/plans](docs/superpowers/plans). Read the spec before you change a feature.

## The shape of the system

Cue is a client-server system with a layered back end.

```
app/ (React Native, Expo)          server/ (Node.js, Express, SQLite)
  screens  ->  view models  ->  api/client.ts  --HTTP-->  api/app.ts  ->  services  ->  repositories  ->  SQLite
                                                                             |
                                                                             +-> adapters -> Canvas (read-only), Claude
```

- The app talks to the server only through `app/src/api/client.ts`. It never calls Canvas or Claude.
- Only the server reaches Canvas and Claude, each through one adapter.
- Each service owns its tables and reaches them only through its repository.

## Code map

Each subsystem from the P2 document has its own folder in `server/src`.

| Subsystem (P2) | Server folder | What it does |
|---|---|---|
| API layer | `api/app.ts` | Every route, request checks (zod), sign-in by device token, and the mapping from errors to HTTP replies |
| Canvas Reader | `canvasReader/` | Syncs courses, assignments and events from Canvas, and shows changes for review before they are saved |
| Canvas adapters | `canvas/` | `CanvasClient` (reads) and `CanvasLogin` (the login flow), each with an HTTP version and a fake for tests |
| Schedule Manager | `schedule/` | Courses, items (assignments, exams, events) and accepted study blocks |
| Planner | `planner/` | Proposes study blocks inside the student's study times. `DefaultStrategy.ts` holds the planning rules |
| Reminder Service | `reminders/` | Start reminders, follow-ups and the inbox. `plan.ts` holds quiet hours and the four-a-day limit |
| Material Store | `materials/` | Topics and study material, including slides read from PDF and PowerPoint files |
| Question Generator and Quiz Runner | `quiz/` | Builds quizzes from the student's own material and checks every question against it |
| Progress Tracker | `progress/` | Quiz results by topic, and the weak topics |
| Accounts | `accounts/` | Anonymous device accounts. No name or email is stored |
| Data layer | `db.ts`, `crypto.ts` | The SQLite schema and its migrations, and encryption of the Canvas token |

`server/src/index.ts` builds every service and connects them. `server/src/config.ts` reads the settings from `server/.env` (see `server/.env.example`).

The app in `app/src` follows MVVM.

| Folder | What it holds |
|---|---|
| `screens/` | One folder per area (today, schedule, courses, quiz, inbox, settings, sheets). Screens draw and hand every action to a view model |
| `viewmodels/` | Hooks such as `useToday` that load data and handle actions, and plain functions such as `today.ts` that hold the logic and are easy to test |
| `api/` | `client.ts` (every call to the server) and `types.ts` (the shapes the server sends) |
| `notifications/` | Local notifications for reminders, behind the `LocalNotifier` interface |
| `navigation/` | Screens and their parameters (`types.ts`, `RootNavigator.tsx`) |
| `ui/` | Design tokens (`tokens.ts`) and the shared components in `ui/kit` |

## How a request travels

As an example, here is what happens when a student accepts a study block.

1. The Schedule screen calls its view model, which calls `api.acceptBlock()` in `app/src/api/client.ts`.
2. The client sends `POST /api/blocks/:id/accept` with the phone's device token.
3. In `api/app.ts`, the sign-in middleware turns the token into a student id. The route checks the request and calls the Schedule Manager.
4. `ScheduleService` saves the block through `ScheduleRepository`.
5. The Schedule Manager then tells its observers that the schedule changed (`onChange` and `onSaved` in `index.ts`). The Planner re-plans, and the Reminder Service rebuilds that student's reminders. The Schedule Manager does not know who is listening.
6. If anything throws, the error handler at the bottom of `api/app.ts` turns the error into a status code and a short message.
7. Back on the phone, the client reports the change. The view model reloads, and `RemindersProvider` fetches the new reminders and schedules them.

## Design patterns and where they live

| Pattern | Where | Why it matters when you change code |
|---|---|---|
| Layered | `api` → services → repositories → SQLite | Keep SQL out of services and routes. Keep business rules out of routes |
| Adapter | `canvas/CanvasClient.ts`, `quiz/QuestionGenerator.ts` | To change how Cue reaches Canvas or the question service, write a new adapter. The services do not change |
| Strategy | `planner/types.ts` (`PlanningStrategy`), `planner/DefaultStrategy.ts` | A new way to plan is a new strategy, passed to `PlannerService` |
| Observer | `ScheduleService.onChange` and `onSaved`, wired in `index.ts` | To react to schedule changes, add a listener. Do not call your service from the Schedule Manager |
| Repository | Each `*Repository.ts` | All SQL for a table lives in one place |
| MVVM | `app/src/screens` and `app/src/viewmodels` | Put logic in view models so it can be tested without drawing a screen |

## Rules that must not break

- **Canvas is read-only.** `HttpCanvasClient` only sends GET requests. Never add a request that writes to Canvas.
- **Only the server reaches Canvas and Claude.** The app talks only to the Cue server.
- **The Canvas token stays encrypted.** It is encrypted with `CUE_SECRET_KEY` (`crypto.ts`) before it is saved, and it is never sent back to the phone.
- **No names or emails are stored.** Accounts are anonymous device accounts.
- **Every quiz question must quote the student's own material.** `quiz/checkQuestions.ts` drops any question that doesn't.
- **Cue works without a question service key.** Without `CUE_QUESTION_API_KEY`, `chooseGenerator.ts` uses the offline generator, so the demo and the tests run offline.
- **Every student sees only their own data.** Every service method takes the student id, and every query filters by it.

## Making a change

### Add an endpoint and use it in the app

1. **Rule and data.** Add the method to the right service, and any SQL to its repository. If you need a new table or column, add a migration at the end of `MIGRATIONS` in `server/src/db.ts`. Never edit an old migration. `openDb` applies each new migration once, in order.
2. **Route.** Add the route in `server/src/api/app.ts` inside the signed-in router (`api.get(...)`, `api.post(...)`). Check the body with a zod schema in `schemas`. If your service throws a new error, map it to a status code in the error handler at the bottom of the file.
3. **Wiring.** A new service is built in `server/src/index.ts`, added to `Services` in `app.ts`, and built the same way in `server/test/helpers.ts`.
4. **Server test.** Add a test in `server/test`. `setup()` in `helpers.ts` gives you the whole server on an in-memory database with a fixed clock (`NOW`) and a fake Canvas. `env.newStudent()` gives you a signed-in student who can call the API. `reminders.test.ts` is a good example to copy.
5. **App.** Add the call to `app/src/api/client.ts` and its types to `app/src/api/types.ts`. Put the logic in a view model, and keep the screen to drawing. A new screen also needs an entry in `app/src/navigation/types.ts` and `RootNavigator.tsx`.
6. **App test.** Add a test in `app/__tests__`. `app/test-support/fakeServer.ts` stands in for the server, so teach it the new route. `fakeNotifier.ts` stands in for notifications.

### Change a rule

Most rules sit in one small file with its own tests.

| To change | Edit | Test |
|---|---|---|
| Quiet hours default, or the four-a-day limit | `server/src/reminders/plan.ts` | `server/test/reminderPlan.test.ts` |
| How study blocks are placed | `server/src/planner/DefaultStrategy.ts`, `planner/config.ts` | `server/test/strategy.test.ts`, `planner.test.ts` |
| What Cue reads from Canvas | `server/src/canvas/HttpCanvasClient.ts`, `canvasReader/` | `server/test/httpCanvasClient.test.ts`, `canvasSync.test.ts` |
| Quiz size and daily question limits | `CUE_QUESTION_MAX_*` in `server/.env` | `server/test/config.test.ts`, `quizzes.test.ts` |
| The prompt sent to the question service | `server/config/question-prompt.md` | `server/test/claudeGenerator.test.ts` |
| What a reminder says | `app/src/notifications/reminderText.ts` | `app/__tests__/reminders.test.tsx` |

If the rule is part of a feature's design, update its spec in `docs/superpowers/specs` too, so the next developer sees why it changed.

## Before you push

Run these from the repository root, and make sure all of them pass.

```bash
cd server && npm run typecheck && npm test
cd ../app && npm run typecheck && npm run lint && npm test
```

To run one test file, use `npx vitest run test/reminders.test.ts` in `server`, or `npx jest __tests__/reminders.test.tsx` in `app`.

To try a change by hand without installing Canvas, run the mock Canvas (`npm run mock-canvas` in `server`, see the README). Before a release, test once against the local Canvas or a real one.
