# Cue developer guide

This guide is for a developer who will change Cue's code. It explains how the code is organised, where each part of the behaviour lives, and how to make the common kinds of change safely. To install and run Cue, start with the [README](../README.md). For what the app does from a student's point of view, see the [user guide](user-guide.md).

The design reasoning behind this structure is in *Cue Architecture and Design* (`Cue Architecture and Design.pdf` at the repository root). Each feature also has a design spec and an implementation plan in `docs/superpowers/specs/` and `docs/superpowers/plans/`, and a report in `docs/reports/`.

## 1. Architecture in one page

Cue is a **client–server** system with a **layered** back end:

```
Phone app (React Native, Expo)
   │  REST over HTTPS/HTTP, JSON (multipart for slide uploads)
   ▼
API layer            server/src/api/app.ts       validation, authentication, error mapping
   ▼
Subsystems           server/src/<subsystem>/      one folder each, service + repository
   ▼
Data layer           server/src/db.ts             SQLite (better-sqlite3), migrations
```

Three outside services are each reached through one **adapter**:

| Outside service | Adapter interface | Real implementation | Test/offline implementation |
| --- | --- | --- | --- |
| Canvas REST API (read-only) | `CanvasClient` (`server/src/canvas/CanvasClient.ts`) | `HttpCanvasClient` | `FakeCanvasClient`, and the mock Canvas (`scripts/mock-canvas.mjs`) |
| Canvas login (OAuth) | `CanvasLogin` (`server/src/canvas/CanvasLogin.ts`) | `HttpCanvasLogin` | `FakeCanvasLogin` |
| Question service | `QuestionGenerator` (`server/src/quiz/QuestionGenerator.ts`) | `ClaudeQuestionGenerator` (Anthropic SDK) | `OfflineQuestionGenerator` |
| Phone notifications | `LocalNotifier` (`app/src/notifications/LocalNotifier.ts`) | `ExpoLocalNotifier` (expo-notifications) | a fake in the app tests |

Rules the whole codebase keeps (from the P1 requirements):
- **Cue never writes to Canvas.** `HttpCanvasClient` only sends GET requests. The Canvas token is sent only to the Canvas host and is dropped when a file download redirects elsewhere.
- **No name or email is stored.** A student is an anonymous account; a Canvas login is kept as a keyed hash of the Canvas user ID.
- **The question service gets only the selected material's text**, under opaque labels (`M1`, `M2`, …). Never names, titles, IDs or file names.
- **The Canvas token never reaches the phone.** It is stored encrypted (AES-256-GCM) with `CUE_SECRET_KEY`.

## 2. Repository layout

```
server/                  back end (Node.js 22, TypeScript, Express 5, SQLite)
  src/index.ts           composition root: builds every subsystem and wires them together
  src/config.ts          environment variables and their defaults
  src/db.ts              schema and migrations
  src/api/app.ts         every HTTP route
  src/<subsystem>/       see section 3
  config/question-prompt.md   instructions sent to the question service
  test/                  Vitest + supertest
app/                     phone app (Expo SDK 58, React Native, TypeScript)
  App.tsx, index.ts      entry point
  src/api/               API client and the shared types
  src/navigation/        stack and tab navigators, start-up logic
  src/screens/           one folder per area; sheets are modal forms
  src/viewmodels/        hooks and pure functions holding screen logic (MVVM)
  src/notifications/     reminders on the phone
  src/ui/                design tokens and the UI kit
  __tests__/, test-support/   Jest (jest-expo) and a fake server
scripts/                 mock Canvas, demo files, Docker Canvas scripts (macOS)
seed/                    demo courses, students and slide text for both Canvases
docs/                    guides, specs, plans, reports, design mockups
.github/workflows/ci.yml type checks, lint and tests on every push
```

## 3. Server subsystems

Each subsystem has a **service** (the rules, called by the API layer and by other services) and a **repository** (the only code that touches its tables). A subsystem never reads another subsystem's tables; it calls that subsystem's service.

| Folder | Subsystem (P2 name) | Use cases | What it does |
| --- | --- | --- | --- |
| `accounts/` | Accounts | all | Anonymous device accounts, device tokens, Canvas identity, moving a phone's data when it logs in to an existing account |
| `canvas/` | Canvas adapters | UC1, UC5 | `CanvasClient` and `CanvasLogin` and their HTTP and fake implementations |
| `canvasReader/` | Canvas Reader | UC1, UC5 | Connect and log in, sync preview (`diff.ts` sorts new, changed, removed, skipped), confirm, list and download course files |
| `schedule/` | Schedule Manager | UC2 | Courses, items, statuses, study blocks as stored; raises `onChange` and `onSaved` events |
| `planner/` | Planner | UC3, UC7 | Proposes study blocks (`DefaultStrategy`), keeps study times and the daily limit, adds `reviewTopics` to exam blocks |
| `reminders/` | Reminder Service | UC4 | Plans start reminders and follow-ups (`plan.ts`: 4 a day, quiet hours, time zones), the inbox, answers |
| `materials/` | Material Store | UC5 | Topics and material; reads PDF and PPTX text (`slides.ts`); the little-text rule |
| `quiz/` | Question Generator and Quiz Runner | UC6 | Builds passages (`passages.ts`), calls the generator, checks every question against its quote (`checkQuestions.ts`), marks answers (`markers.ts`), flags, daily limit |
| `progress/` | Progress Tracker | UC7 | Records results per topic; weakest-first ordering |

### How they are wired (`server/src/index.ts`)
- The Planner listens to `schedule.onChange` and re-plans; the Reminder Service listens to `schedule.onSaved` and rebuilds a student's reminders. This is the **Observer** pattern: the Schedule Manager doesn't know either exists.
- `chooseGenerator(config.questions)` picks Claude when `CUE_QUESTION_API_KEY` is set, otherwise the offline generator. The server prints which one at start-up.
- Tests build the same graph with fakes in `server/test/helpers.ts`.

### Design patterns and where they are
| Pattern | Where |
| --- | --- |
| Layered architecture | app → `api/app.ts` → services → repositories → `db.ts` |
| Adapter | `CanvasClient`, `CanvasLogin`, `QuestionGenerator`, `LocalNotifier` |
| Strategy | `planner/DefaultStrategy.ts` (`PlanningStrategy`), `quiz/markers.ts` (`MarkerRegistry`, one marker per question type) |
| Observer | `ScheduleService.onChange` / `onSaved` |
| Repository | `*Repository.ts` in each subsystem |
| Model–View–ViewModel | `app/src/viewmodels/` hooks used by `app/src/screens/` |

## 4. Data

- SQLite through `better-sqlite3`, one file (`CUE_DB_FILE`, default `server/cue.db`). Write-ahead logging and foreign keys are on.
- `db.ts` holds the first schema (`SCHEMA`) and a list of `MIGRATIONS`. The database's `user_version` records how many have run; `openDb` applies the rest in order, each in a transaction, and checks foreign keys before committing.
- Every table has `student_id … REFERENCES students(id) ON DELETE CASCADE`, so **Delete all my data** removes everything.
- Dates are stored as ISO 8601 strings in UTC. Local days (study times, quiet hours, the daily quiz limit) use the time zone the app reports, kept in the Planner's settings.

**To change the schema:** add a new string to the end of `MIGRATIONS`. Never edit one that has shipped. Add a test in `server/test/migrations.test.ts` that upgrades a database made by the previous version.

## 5. API

All routes except `GET /health` and `POST /api/devices` need `Authorization: Bearer <device token>`. Request bodies are validated with zod schemas at the top of `api/app.ts`; errors come back as `{ error, message }` with a code the app maps to a message in `app/src/api/client.ts` (`friendlyMessage`). Another student's IDs always give `404 not_found`.

| Method and path | Purpose |
| --- | --- |
| `GET /health` | Server is up |
| `POST /api/devices` | New anonymous account; returns `deviceToken` |
| `DELETE /api/device` | Log this phone out |
| `DELETE /api/account` | Delete the account and all its data |
| `GET` · `PUT` · `DELETE /api/canvas/connection` | Connection status; connect with `{ baseUrl, token }`; disconnect |
| `POST /api/canvas/login` · `/api/canvas/login/finish` | Start and finish Log in with Canvas (OAuth) |
| `POST /api/canvas/sync` | Read Canvas; returns `newItems`, `changed`, `removed`, `skipped` (stores nothing) |
| `POST /api/canvas/sync/confirm` | Apply `{ syncId, accept, dates? }` |
| `GET` · `POST /api/courses` | List or add courses |
| `GET /api/schedule/week?from=&days=` · `GET /api/schedule/overview` | Items, undated items, study blocks, shortfalls |
| `GET` · `PUT /api/planner/settings` | Study times, daily limit, time zone |
| `POST /api/blocks/accept` · `/api/blocks/:id/accept` · `/reject` · `/move` | Accept all in a range; accept, reject or move one block |
| `POST /api/items` · `PATCH` · `DELETE /api/items/:id` · `PUT /api/items/:id/status` | Add, edit, delete items; set status |
| `GET /api/reminders` · `PUT /api/reminders/settings` · `POST /api/reminders/:id/answer` · `/dismiss` | Reminder schedule and inbox; settings; follow-up answers |
| `GET` · `POST /api/courses/:courseId/topics` · `GET` · `PATCH` · `DELETE /api/topics/:id` | Topics |
| `GET /api/exams/:itemId/topics` | An exam's topics and material |
| `GET /api/courses/:courseId/material` | All material of a course (quiz setup) |
| `POST /api/materials` (multipart) · `GET` · `PATCH` · `DELETE /api/materials/:id` | Material with an optional slide file (25 MB) |
| `GET /api/courses/:courseId/canvas-files` · `POST /api/materials/import` | Import from Canvas |
| `POST /api/quizzes` · `POST /api/quizzes/:id/questions/:qid/answer` · `/flag` · `GET /api/quizzes/:id/result` | Quizzes |

## 6. The app

- **Entry:** `App.tsx` creates the `ApiClient` and providers, and opens Welcome or the tabs; `navigation/startup.ts` shares what start-up learned (such as whether Log in with Canvas is available) with the screens.
- **Navigation:** `navigation/RootNavigator.tsx`. Three tabs (Today, Schedule, Courses) inside a stack with Course, Topic, Study times, What Cue keeps, Inbox, and full-screen modals (Review, TokenConnect, Settings, QuizSetup, Quiz). Route parameters are typed in `navigation/types.ts`.
- **MVVM:** a screen in `screens/` renders; its hook in `viewmodels/` (e.g. `useTopics`, `useQuiz`) loads data through `useApi()` and holds the state; rules that need no React (ordering, labels, selection) are pure functions in `viewmodels/*.ts` so they are tested without rendering.
- **API client:** `api/client.ts`. It keeps the device token in AsyncStorage, adopts a new one when a Canvas login moves the phone to an existing account, and turns server errors into messages.
- **Server address:** `src/config.ts`. `EXPO_PUBLIC_SERVER_URL` if set, otherwise the computer serving the app (from Expo's host URI) on port 3000.
- **Reminders:** `notifications/RemindersProvider.tsx` asks the server for the schedule and hands it to `LocalNotifier`, re-syncing when the app opens, returns to the front, or after any change to blocks, items, study times or reminder settings.
- **UI:** `ui/tokens.ts` (colours for light and dark, spacing, type) and `ui/kit/` (buttons, cards, rows, steppers, toast). Use the kit rather than new raw components.
- **Packages:** the app must run in Expo Go. Add native packages only at the version in `node_modules/expo/bundledNativeModules.json`.

## 7. How to make common changes

**Add an API route**
1. Add a zod schema in `api/app.ts` and the route, calling a service method (never a repository).
2. Put the rules in the service; add repository methods for any new queries.
3. Map any new error class to a status and code in `describe()` at the bottom of `app.ts`, and add a friendly message in `app/src/api/client.ts`.
4. Add the method to `ApiClient` and the types to `app/src/api/types.ts`; add the route to `app/test-support/fakeServer.ts`.
5. Tests: a supertest case in `server/test/`, including another student's ID giving 404.

**Add a screen**
Add the screen in `screens/<area>/`, its hook in `viewmodels/`, the route in `RootNavigator.tsx` and its parameters in `navigation/types.ts`. Test the pure logic in `__tests__/*.test.ts` and the screen with the fake server in `__tests__/*.test.tsx`.

**Read something new from Canvas**
Add a method to `CanvasClient`, implement it in `HttpCanvasClient` (GET only, paginated with `nextLink`) and `FakeCanvasClient`, add the endpoint to `scripts/mock-canvas.mjs`, add its scope to `CANVAS_SCOPES` in `canvas/CanvasLogin.ts` and to the README's scope list. A developer key without the new scope can't log in, and students must connect again.

**Change how study blocks are planned**
The rules are in `planner/DefaultStrategy.ts`; the defaults (block length, study minutes per kind, lead days, study windows) in `planner/config.ts`. Write a new `PlanningStrategy` for a different approach and pass it to `PlannerService`. Tests: `strategy.test.ts`, `planner.test.ts`.

**Change reminder rules**
`reminders/plan.ts` is pure: given blocks, settings, time zone and what was already shown, it returns what to send and what goes to the inbox. Tests: `reminderPlan.test.ts` (midnight, time zones, daylight saving).

**Change the question service**
The prompt is `server/config/question-prompt.md` (or `CUE_QUESTION_PROMPT_FILE`). The model is `CUE_QUESTION_MODEL`. For another provider, implement `QuestionGenerator` and choose it in `quiz/chooseGenerator.ts`. Every question still passes `checkQuestions.ts`, so a provider can't put text in front of a student that isn't in their material.

**Add a question type**
Add the type, a `QuestionMarker` in `quiz/markers.ts` registered in `MarkerRegistry`, the generator output and the quiz screen. The Quiz Runner never compares answers itself.

## 8. Tests

| Suite | Command | Uses |
| --- | --- | --- |
| Server | `cd server && npm test` | Vitest + supertest; in-memory SQLite; `FakeCanvasClient`, `FakeCanvasLogin`, a fake generator; PDF and PPTX fixtures built in the test |
| Server types | `cd server && npm run typecheck` | |
| App | `cd app && npm test` | Jest with `jest-expo`; `test-support/fakeServer.ts` answers `fetch`; a fake `LocalNotifier` |
| App types and lint | `cd app && npm run typecheck && npm run lint` | |
| Shell scripts | `bash scripts/local-canvas.test.sh` | macOS only (the Docker Canvas scripts use macOS tools) |

CI (`.github/workflows/ci.yml`) runs the server type check and tests, and the app type check, lint and tests, on every push and pull request.

Tests cover, among others: each use case through the API; another student's data being invisible on every route; the privacy rules (what reaches the question service, the token never leaving the Canvas host); slide reading (damaged, locked, scanned, oversized and renamed files); quiz checks (quotes that aren't in the material are dropped); reminders across midnight, time zones and daylight saving; migrations; and each screen against the fake server.

## 9. Conventions

- **Install with `npm ci`, not `npm install`.** npm 11 has been seen to drop platform-specific entries from the lockfiles when installing, which then stops the tests from starting. When you add a package, check that the lockfile diff only adds lines.
- `better-sqlite3` runs Node's native build tool on install even though it ships prebuilt binaries, so a machine needs Python and a C++ build tool (see the README).
- One feature per branch. Write the design in `docs/superpowers/specs/`, the plan in `docs/superpowers/plans/`, and a report in `docs/reports/` when it is done.
- Commit messages are plain sentences saying what changed for the student or developer.
- Keep the privacy rules in section 1. Any change that sends data off the server, or reads new data from Canvas, also updates **What Cue keeps** (`app/src/screens/settings/WhatCueKeepsScreen.tsx`).

## 10. Known limits

- Reminders are local notifications scheduled by the app (Expo Go on Android can't receive remote push). Android may deliver a few minutes late; a force-stopped app shows nothing until it is opened; the inbox covers both.
- PowerPoint speaker notes, old `.ppt` files and text inside pictures are not read.
- The question service has been exercised against a stand-in in tests; run one real quiz with a key before relying on it.
- Import from Canvas is tested against the mock and the Docker Canvas, not yet a school's production Canvas.
