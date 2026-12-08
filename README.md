# Cue

Cue is a study app for university students who use Canvas. It plans the work, tells students when to start it, and tests whether they know it.

The repository has two parts: `server/` (Node.js, Express, SQLite) and `app/` (React Native with Expo, run in **Expo Go** on a phone).

This README is the single guide to the project: how to install and run it from a fresh clone, how to use every feature, and how to change the code. The design and its reasoning are in `Cue Architecture and Design.pdf`; each feature's design, plan and test report are in `docs/`.

**Demo video:** *(add the link here, and check it opens in a private browser window)*

## Contents

1. [What works](#what-works)
2. [Install and run](#install-and-run)
3. [Connecting the phone](#connecting-the-phone)
4. [User's manual](#users-manual)
5. [Developer documentation](#developer-documentation)
6. [Settings reference](#settings-reference)
7. [Mock Canvas and Local Canvas](#mock-canvas-and-local-canvas)

**For reviewers**

| You want to check | Where |
| --- | --- |
| Building and running from a fresh clone | [Install and run](#install-and-run), then [Connecting the phone](#connecting-the-phone) if the phone can't connect |
| Which use cases work and which don't | [What works](#what-works) |
| A user guide covering every use case | [User's manual](#users-manual) |
| Documentation for changing the code | [Developer documentation](#developer-documentation) |
| What the tests cover, and how to run them | [Tests and what they cover](#tests-and-what-they-cover) |

## What works

| Use case | Status |
| --- | --- |
| UC1 Retrieve schedule data from Canvas (Log in with Canvas, or an access token; review before saving) | Works |
| UC2 View and edit the schedule (Today, Schedule, Courses; add, edit, status) | Works |
| UC3 Suggest a study schedule (study blocks inside your study times; accept, move, reject) | Works |
| UC4 Start reminder and follow-up (4 a day, quiet hours, inbox) | Works in Expo Go; Android may deliver a few minutes late |
| UC5 Add study material (notes, PDF and PowerPoint text, Import from Canvas) | Works |
| UC6 Quiz on request (offline questions without a key, Claude with one) | Works |
| UC7 Show weak topics (course, exam, and Topics to review on study blocks) | Works |

**Known limitations**
- The app runs in Expo Go; there is no App Store or Play Store build.
- Import from Canvas has been tested against the mock and the Docker Canvas, not a school's production Canvas.
- PowerPoint speaker notes, old `.ppt` files and text inside pictures are not read.
- Reminders are notifications the phone schedules itself. A force-stopped app shows none until it is opened again; the in-app inbox always has them.

## Install and run

You need one computer (macOS, Windows or Linux) and one phone (iPhone or Android). About 15 minutes.

### 1. Install the tools (once)

| Tool | How to get it |
| --- | --- |
| Node.js 22 or later (with npm) | nodejs.org. Check with `node -v` |
| Git | git-scm.com |
| Python 3 and a C++ build tool, needed by the SQLite package when it installs | **macOS:** `xcode-select --install`. **Windows:** tick "Automatically install the necessary tools" in the Node.js installer, or install Visual Studio Build Tools with "Desktop development with C++". **Linux:** `sudo apt install build-essential python3` |
| **Expo Go** on the phone | App Store or Google Play |

### 2. Get the code and install

```bash
git clone https://github.com/pTapendra/CUE.git
cd CUE
cd server && npm ci
cd ../app && npm ci
cd ..
```

Use `npm ci`, not `npm install`: it installs exactly the versions in the lockfiles.

### 3. Configure the server

Copy `server/.env.example` to `server/.env` (macOS/Linux: `cp server/.env.example server/.env`; Windows: `copy server\.env.example server\.env`). Make a secret key:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Open `server/.env` and set these two lines:

```
CUE_SECRET_KEY=<the key you just made>
CUE_ALLOW_INSECURE_CANVAS=1
```

The second line lets the server talk to the mock Canvas, which uses `http://`. Leave the `CUE_CANVAS_*` lines commented out for now.

### 4. Start three things, each in its own terminal

**Terminal 1: a mock Canvas** (demo courses, students and slide files; no Docker, no account):

```bash
cd server
npm run mock-canvas
```

It prints a list of demo tokens such as `maya-demo-token`. Keep it running.

**Terminal 2: the Cue server**

```bash
cd server
npm run dev
```

You should see `Cue server listening on http://localhost:3000`. Check it by opening http://localhost:3000/health in a browser: it shows `{"ok":true}`.

**Terminal 3: the app**

```bash
cd app
npx expo start -c
```

It shows a QR code.

### 5. Open the app on the phone

1. Scan the QR code: on iPhone with the Camera app, on Android from inside Expo Go. If the phone can't load the app, see [Connecting the phone](#connecting-the-phone).
2. On the Welcome screen, tap **Connect Canvas**.
3. **Canvas address:** `http://localhost:4000` (type the `http://`). **Access token:** `maya-demo-token`. Tap **Connect and sync**.

   The address is `localhost` because the Cue server, not the phone, talks to Canvas, and both run on your computer.
4. Review what Cue found, enter a date for the Midterm Exam, and tap **Save**.

Then follow the [User's manual](#users-manual) to try each use case. Software Engineering has slide files for **Import from Canvas**.

To start again as a new student, use another token from Terminal 1 (`liam-demo-token`, `aisha-demo-token`, …). To wipe all data, stop the server and delete `server/cue.db*`.

## Connecting the phone

The phone has to reach two things on your computer: the app bundle (port 8081, from `npx expo start`) and the Cue server (port 3000). The app finds the server on the same computer that serves it. Pick the first route that works.

### Route A: same Wi-Fi (simplest)
Phone and computer on the same Wi-Fi, as in the quick start.

### Route B: Android phone with a USB cable (any network)
1. On the phone: Settings → About phone → Software information → tap **Build number** 7 times; then Developer options → turn on **USB debugging**.
2. On the computer, install Android's platform tools (macOS: `brew install --cask android-platform-tools`; Windows/Linux: "SDK Platform-Tools" from developer.android.com) and plug the phone in. Choose **Transferring files** on the phone and allow USB debugging.
3. Run:
   ```bash
   adb devices                      # shows the phone as "device"
   adb reverse tcp:8081 tcp:8081    # the app
   adb reverse tcp:3000 tcp:3000    # the Cue server
   ```
4. In Expo Go, tap **Enter URL manually** and type `exp://localhost:8081`.

Run the two `adb reverse` lines again after unplugging the phone.

### Route C: networks that block devices from each other (campus or hotel Wi-Fi), any phone
Make both the app and the server reachable over the internet with tunnels:
1. App: stop Terminal 3 and run `npx expo start --tunnel -c` (accept if it offers to install `@expo/ngrok`).
2. Server: in another terminal, open a tunnel to port 3000, for example with Cloudflare's free quick tunnel (`cloudflared tunnel --url http://localhost:3000`, no account; install `cloudflared` first) or ngrok (`ngrok http 3000`, free account). It prints an `https://…` address.
3. Create `app/.env` with `EXPO_PUBLIC_SERVER_URL=<that https address>`, then restart Terminal 3 with `npx expo start --tunnel -c`.
4. Connect with the token form as in the quick start (`http://localhost:4000` still works: the server reaches the mock on your computer).

### Troubleshooting

| What you see | Likely cause | What to do |
| --- | --- | --- |
| Expo Go keeps loading, or "Could not connect to development server" | The phone can't reach port 8081 | Same Wi-Fi? Firewall (below)? VPN on the computer? Try route B or C. |
| The app opens but says "Cannot reach the Cue server" | The phone can't reach port 3000 | Is Terminal 2 running? On the phone's browser open `http://<computer's IP>:3000/health`. If it doesn't load, see the firewall row, or use route B or C. |
| macOS asks whether "node" may accept incoming connections | macOS firewall | Click **Allow**. Or System Settings → Network → Firewall → Options → allow node. |
| Windows Defender Firewall prompt for Node.js | Windows firewall | Allow on **Private** networks (and Public if you're on campus Wi-Fi). |
| The app reaches the wrong computer | Several network adapters or a VPN | Find your Wi-Fi IP (macOS: `ipconfig getifaddr en0`; Windows: `ipconfig`) and put `EXPO_PUBLIC_SERVER_URL=http://<that IP>:3000` in `app/.env`, then restart with `-c`. |
| "Port 8081 is being used" | Another Expo is running | Stop it, or use `npx expo start --port 8082 -c`. |
| Expo Go says the project is incompatible with this version | Expo Go doesn't match SDK 58 | Get the Expo Go for SDK 58 from expo.dev/go. |
| The app looks out of date after `git pull` | Expo's cache | Restart with `npx expo start -c`. |
| `npm ci` fails building `better-sqlite3` | No Python or C++ build tool | Install them (step 1) and run `npm ci` again. |
| "Canvas no longer accepts Cue's access" | Wrong token, or the mock was restarted with other data | Use a token printed in Terminal 1. |

Your computer's IP address: macOS `ipconfig getifaddr en0`; Windows `ipconfig` (IPv4 Address of the Wi-Fi adapter); Linux `hostname -I`.

## User's manual

### What you can do

| Use case | What it does | Where |
| --- | --- | --- |
| UC1 Retrieve schedule data | Bring your courses, deadlines and exams in from Canvas | [Canvas](#bring-in-your-canvas-courses-uc1) |
| UC2 View and edit the schedule | See your week, add and edit work, set its status | [Schedule](#your-schedule-uc2) |
| UC3 Suggest a study schedule | Get study blocks before each deadline and accept, move or reject them | [Study plan](#study-plan-uc3) |
| UC4 Start reminder and follow-up | Get told when a study block starts, and asked afterwards how it went | [Reminders](#reminders-uc4) |
| UC5 Add study material | Keep notes and slide text under topics in each course | [Material](#study-material-uc5) |
| UC6 Quiz on request | Get a multiple-choice quiz from the material you choose | [Quizzes](#quizzes-uc6) |
| UC7 Show weak topics | See which topics you did worst on, for a course or an exam | [Weak topics](#weak-topics-uc7) |

The app has three tabs at the bottom: **Today**, **Schedule** and **Courses**. The profile icon at the top of every tab opens **Settings**.

### First start

When you open Cue for the first time, the Welcome screen offers three ways in:

- **Log in with Canvas**: opens your school's Canvas login inside the app. This appears when your Cue server is set up for it.
- **Connect Canvas**: paste a Canvas access token instead (see [Connect with an access token](#connect-with-an-access-token)).
- **Skip for now · add dates by hand**: use Cue without Canvas. You can connect later in Settings.

Cue never asks for your name or email.

### Bring in your Canvas courses (UC1)

#### Log in with Canvas
1. Tap **Log in with Canvas** and sign in as you normally do.
2. Cue reads your courses, assignments, exams and calendar events. It only reads: it never changes anything in Canvas.
3. The **review** screen lists what Cue found (see [Check what Cue found](#check-what-cue-found)).

#### Connect with an access token
1. Tap **Connect Canvas**. Enter your school's Canvas address, for example `yourschool.instructure.com`.
2. Tap **Open Canvas to create a token**. In Canvas: **Account → Settings → Approved Integrations → + New Access Token**. Copy the token; Canvas shows it only once.
3. Paste it into **Access token** and tap **Connect and sync**.

The token is stored encrypted on the Cue server, never on your phone. You can delete it in Canvas at any time.

#### Check what Cue found
Nothing is saved until you confirm it. The review screen shows:
- **New** items, ticked. Untick anything you don't want; Cue remembers what you skipped, and **Show N skipped** brings them back.
- **Changed** items (a new date or title in Canvas).
- **Removed from Canvas**: items Cue will remove.
- Exams with **Canvas has no date for this exam**: enter the date yourself, or leave it and add it later.

Tap **Save**. Cue recognises exams by their titles (exam, midterm, final, test). You can change an item's type later.

#### Sync again later
Tap the **sync icon** at the top of Today, Schedule or Courses, or **Settings → Sync now**. The line under the header says when Canvas was last synced. If nothing changed, you see a check mark and no review screen.

If Canvas rejects your login (for example, the token was deleted), Cue asks you to connect again and keeps everything already saved.

### Your schedule (UC2)

#### Today
Today shows **Up next** (today's study blocks), what is **due soon**, and exams that still need a date (**Add date**). Tick the circle next to an item to mark it done.

#### Schedule
Schedule is a time grid of your deadlines, Canvas events and study blocks.
- Switch between **Day**, **3 days** and **Week**.
- Use the arrows for earlier or later days. Tap the Schedule tab again to come back to today.

#### Add, edit and delete work
- Tap **+** to add an item: a title, its type (**Assignment**, **Exam** or **Event**), the due or exam date, its course, and for assignments and exams the **study time** it needs.
- Tap an item to edit it. Canvas items can be edited too; your changes to the type and status stay when you sync.
- Set its status: **Not started**, **In progress**, **Done** or **Postponed**.
- **Delete** removes it from your schedule.

#### Courses
Courses lists your courses, each exam's study-plan progress, and exams that need a date. Tap a course to see its **Exams**, its **Work**, and its **Topics** (see [Study material](#study-material-uc5)).

### Study plan (UC3)

#### Tell Cue when you can study
**Settings → Study times**: for each day of the week, the hours you can study, or **No studying**. Set a **Daily limit** for the most study time in one day. Tap **Save**.

#### Suggested study blocks
Cue suggests one-hour study blocks before each exam and assignment that isn't done, inside your study times and daily limit, nearest deadline first. Suggestions appear on Schedule and Today. When there isn't enough free time before a deadline, Cue says so.

Each item's **study time** (in its edit sheet) sets how many hours Cue plans for it.

#### Accept, move or reject
Tap a block to open it:
- **Accept** keeps it in your plan. Accepted blocks never move on their own.
- **Move** lets you pick a new start, then **Move here**.
- **Not this time** rejects it; Cue suggests another time if there is one.
- **Accept all** (on Schedule) accepts every suggestion on screen.

On Today, **Start** marks the work In progress, **Done** marks it done, and **Stop** sets it back to Not started.

### Reminders (UC4)

#### Turning them on
The first time you accept a block, a card explains reminders. **Allow** shows your phone's own permission prompt. **Not now** is fine too: reminders still reach the in-app inbox.

#### What you get
- **When a block starts**: "Time to start: *item*" for an item's first block, "Study block: *item*" for later ones. Tap it to open the block.
- **When a block ends**: "How did it go?". Tap it and choose **Not started**, **In progress**, **Done** or **Postponed**. **Later** keeps it in the inbox.
- Only accepted blocks get reminders. Moving a block moves its reminders; rejecting it removes them.
- The text on your lock screen shows the item and times, never the course name or scores.

#### Limits and the inbox
- At most **4 reminders a day**, and none in your **quiet hours** (22:00–08:00 unless you change them). A reminder due in quiet hours waits until they end.
- Anything held back goes to the **inbox**, with the reason. The bell on Today shows how many are waiting. Tap one to open it, or **Dismiss** it.

#### Reminder settings
**Settings → Reminders**: turn reminders on or off, and set quiet hours. If your phone blocks notifications for Cue, Settings says so, with **Open phone settings**.

On Android a reminder can arrive a few minutes late. If you force-stop the app, notifications come back when you next open it; the inbox always has them.

### Study material (UC5)

Material lives under **topics** in each course: **Courses → a course → Topics**.

#### Add material
1. Tap **Add material**.
2. Pick a topic, or type a **New topic**.
3. Add a **note** in your own words, a **slide file**, or both:
   - **Choose file** takes a PDF or PowerPoint (`.pptx`) file of up to 25 MB from your phone.
   - **Import from Canvas** (for Canvas courses) lists the course's PDF and PowerPoint files, from Files and from modules. Pick up to 5; each becomes its own material.
4. Optionally link it to an exam under **For exam**.
5. Tap **Save**.

Cue keeps only the **text** of a slide file, never the file. If it finds little text (for example, scanned slides or text inside pictures), it saves the material anyway and suggests adding a note. Old `.ppt` files, damaged files and password-protected PDFs are refused.

From an exam on a course's Exams tab, **Add material for this exam** opens the same sheet with the exam already chosen.

#### See, edit and delete
- Tap a topic to see its material. Tap a piece of material to edit the note, the exam, or the topic, **Replace file** or **Remove slides**.
- **What Cue read** shows the text Cue took from a slide file.
- On a topic's screen, **Rename** or **Delete topic**. Deleting a topic removes its material, quizzes and results.

Cue never asks you to write notes or take quizzes. When you want to, they're here.

### Quizzes (UC6)

#### Start a quiz
Start from:
- a topic: **Quiz me on this topic**
- a course's Topics tab: **Quiz me on this course**
- an exam: **Quiz me** on its card (only material linked to that exam can be used)

Choose the material to use and the number of **Questions** (3 to 10), then **Start quiz**. Making a quiz can take a few seconds.

#### Answer
- One question at a time, four options, one right.
- After each answer: **Right** or **Not quite**, the explanation, and the passage from your material the question came from.
- **Flag this question** if it is wrong, not in your material or unclear. A flagged question doesn't count in your results.
- At the end, **See results**: your score and the result per topic, weakest first.

If your Cue server has no question-service key, questions are simpler fill-in-the-blank practice questions made from your material, and the quiz says so. You can make up to 20 quizzes a day. If a quiz can't be made, Cue says so and **Try again** keeps your choices.

### Weak topics (UC7)

- **Topics tab**: topics are listed weakest first, by your last quiz on each ("Last quiz: 2 of 5 right"). Topics you haven't been quizzed on show "Not quizzed yet", last.
- **Exam card** (Courses → a course → Exams), for an exam with material: its weakest topics, **Show all N**, **Quiz me** and **Add material for this exam**.
- **Study blocks**: a block for an exam with quiz results shows **Topics to review**, weakest first, so you know what to work on in that block.

### Settings and privacy

- **What Cue keeps** explains what is stored: no name or email; your Canvas login encrypted on the server; your notes and the text of slide files, not the files; quiet hours and which reminders you answered. A quiz sends only the text of the material you selected.
- **Disconnect Canvas**: Cue stops reading Canvas. Your schedule and study plans stay.
- **Log out**: signs this phone out.
- **Delete all my data**: removes your account and everything Cue holds for you, on every phone.

### If something goes wrong

| What you see | What to do |
| --- | --- |
| "Cannot reach the Cue server" | The server isn't running, or the phone can't reach it. See [Connecting the phone](#connecting-the-phone). |
| "Canvas no longer accepts Cue's access. Connect again." | Log in with Canvas again, or create a new token in Canvas. Your saved data stays. |
| "Canvas is not responding" | Try again later. Your saved schedule is still here. |
| "Cue couldn't make a quiz just now" | Tap **Try again**. If it keeps failing, choose more material. |
| "Cue found little text in these slides" | Add a note in your own words so quizzes have something to use. |
| "You've made a lot of quizzes today" | The daily limit is reached; try again tomorrow. |
| No reminder arrived | Check the inbox (bell on Today). Check Do Not Disturb, battery saver, and notification permission in your phone's settings. |

## Developer documentation

### Architecture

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

### Repository layout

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

### Server subsystems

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

#### How they are wired (`server/src/index.ts`)
- The Planner listens to `schedule.onChange` and re-plans; the Reminder Service listens to `schedule.onSaved` and rebuilds a student's reminders. This is the **Observer** pattern: the Schedule Manager doesn't know either exists.
- `chooseGenerator(config.questions)` picks Claude when `CUE_QUESTION_API_KEY` is set, otherwise the offline generator. The server prints which one at start-up.
- Tests build the same graph with fakes in `server/test/helpers.ts`.

#### Design patterns and where they are
| Pattern | Where |
| --- | --- |
| Layered architecture | app → `api/app.ts` → services → repositories → `db.ts` |
| Adapter | `CanvasClient`, `CanvasLogin`, `QuestionGenerator`, `LocalNotifier` |
| Strategy | `planner/DefaultStrategy.ts` (`PlanningStrategy`), `quiz/markers.ts` (`MarkerRegistry`, one marker per question type) |
| Observer | `ScheduleService.onChange` / `onSaved` |
| Repository | `*Repository.ts` in each subsystem |
| Model–View–ViewModel | `app/src/viewmodels/` hooks used by `app/src/screens/` |

### Data

- SQLite through `better-sqlite3`, one file (`CUE_DB_FILE`, default `server/cue.db`). Write-ahead logging and foreign keys are on.
- `db.ts` holds the first schema (`SCHEMA`) and a list of `MIGRATIONS`. The database's `user_version` records how many have run; `openDb` applies the rest in order, each in a transaction, and checks foreign keys before committing.
- Every table has `student_id … REFERENCES students(id) ON DELETE CASCADE`, so **Delete all my data** removes everything.
- Dates are stored as ISO 8601 strings in UTC. Local days (study times, quiet hours, the daily quiz limit) use the time zone the app reports, kept in the Planner's settings.

**To change the schema:** add a new string to the end of `MIGRATIONS`. Never edit one that has shipped. Add a test in `server/test/migrations.test.ts` that upgrades a database made by the previous version.

### API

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

### The app

- **Entry:** `App.tsx` creates the `ApiClient` and providers, and opens Welcome or the tabs; `navigation/startup.ts` shares what start-up learned (such as whether Log in with Canvas is available) with the screens.
- **Navigation:** `navigation/RootNavigator.tsx`. Three tabs (Today, Schedule, Courses) inside a stack with Course, Topic, Study times, What Cue keeps, Inbox, and full-screen modals (Review, TokenConnect, Settings, QuizSetup, Quiz). Route parameters are typed in `navigation/types.ts`.
- **MVVM:** a screen in `screens/` renders; its hook in `viewmodels/` (e.g. `useTopics`, `useQuiz`) loads data through `useApi()` and holds the state; rules that need no React (ordering, labels, selection) are pure functions in `viewmodels/*.ts` so they are tested without rendering.
- **API client:** `api/client.ts`. It keeps the device token in AsyncStorage, adopts a new one when a Canvas login moves the phone to an existing account, and turns server errors into messages.
- **Server address:** `src/config.ts`. `EXPO_PUBLIC_SERVER_URL` if set, otherwise the computer serving the app (from Expo's host URI) on port 3000.
- **Reminders:** `notifications/RemindersProvider.tsx` asks the server for the schedule and hands it to `LocalNotifier`, re-syncing when the app opens, returns to the front, or after any change to blocks, items, study times or reminder settings.
- **UI:** `ui/tokens.ts` (colours for light and dark, spacing, type) and `ui/kit/` (buttons, cards, rows, steppers, toast). Use the kit rather than new raw components.
- **Packages:** the app must run in Expo Go. Add native packages only at the version in `node_modules/expo/bundledNativeModules.json`.

### How to make common changes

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

### Tests and what they cover

| Suite | Command | Uses |
| --- | --- | --- |
| Server | `cd server && npm test` | Vitest + supertest; in-memory SQLite; `FakeCanvasClient`, `FakeCanvasLogin`, a fake generator; PDF and PPTX fixtures built in the test |
| Server types | `cd server && npm run typecheck` | |
| App | `cd app && npm test` | Jest with `jest-expo`; `test-support/fakeServer.ts` answers `fetch`; a fake `LocalNotifier` |
| App types and lint | `cd app && npm run typecheck && npm run lint` | |
| Shell scripts | `bash scripts/local-canvas.test.sh` | macOS only (the Docker Canvas scripts use macOS tools) |

CI (`.github/workflows/ci.yml`) runs the server type check and tests, and the app type check, lint and tests, on every push and pull request.

Tests cover, among others: each use case through the API; another student's data being invisible on every route; the privacy rules (what reaches the question service, the token never leaving the Canvas host); slide reading (damaged, locked, scanned, oversized and renamed files); quiz checks (quotes that aren't in the material are dropped); reminders across midnight, time zones and daylight saving; migrations; and each screen against the fake server.

### Conventions

- **Install with `npm ci`, not `npm install`.** npm 11 has been seen to drop platform-specific entries from the lockfiles when installing, which then stops the tests from starting. When you add a package, check that the lockfile diff only adds lines.
- `better-sqlite3` runs Node's native build tool on install even though it ships prebuilt binaries, so a machine needs Python and a C++ build tool (see [Install the tools](#1-install-the-tools-once)).
- One feature per branch. Write the design in `docs/superpowers/specs/`, the plan in `docs/superpowers/plans/`, and a report in `docs/reports/` when it is done.
- Commit messages are plain sentences saying what changed for the student or developer.
- Keep the privacy rules in section 1. Any change that sends data off the server, or reads new data from Canvas, also updates **What Cue keeps** (`app/src/screens/settings/WhatCueKeepsScreen.tsx`).

### Known limits for developers

- Reminders are local notifications scheduled by the app (Expo Go on Android can't receive remote push). Android may deliver a few minutes late; a force-stopped app shows nothing until it is opened; the inbox covers both.
- PowerPoint speaker notes, old `.ppt` files and text inside pictures are not read.
- The question service has been exercised against a stand-in in tests; run one real quiz with a key before relying on it.
- Import from Canvas is tested against the mock and the Docker Canvas, not yet a school's production Canvas.

## Settings reference

All settings go in `server/.env`. Only `CUE_SECRET_KEY` is needed.

| Setting | Default | What it does |
| --- | --- | --- |
| `PORT` | `3000` | The server's port |
| `CUE_DB_FILE` | `cue.db` | The SQLite database file |
| `CUE_SECRET_KEY` | a temporary key | 32 random bytes, base64. Encrypts Canvas tokens. Without it, saved Canvas logins stop working when the server restarts. |
| `CUE_ALLOW_INSECURE_CANVAS` | off | `1` allows an `http://` or local Canvas address (the mock). Leave off for a real Canvas. |
| `CUE_CANVAS_URL`, `CUE_CANVAS_CLIENT_ID`, `CUE_CANVAS_CLIENT_SECRET` | not set | All three turn on **Log in with Canvas** (see below). Without them, students use the token form. |
| `CUE_QUESTION_*` | see [Question service](#question-service) | Quiz questions |

### Turning on Log in with Canvas

Instead of the token form, students can log in with their Canvas account. This needs a Canvas developer key and the phone must be able to open the Canvas address.
- **With the mock Canvas:** `npm run mock-canvas` prints four lines; put them in `server/.env` and restart the server. **Log in with Canvas** then lists the demo students: tap one. The address it prints is your computer's network address, so it changes when you change Wi-Fi, and the phone must reach port 4000 (route A).
- **With a real Canvas:** create a developer key in Canvas with these scopes, and only these (Cue only reads):

```
url:GET|/api/v1/courses
url:GET|/api/v1/courses/:course_id/assignments
url:GET|/api/v1/calendar_events
url:GET|/api/v1/courses/:course_id/files
url:GET|/api/v1/courses/:course_id/files/:id
url:GET|/api/v1/courses/:course_id/modules
url:GET|/api/v1/courses/:course_id/modules/:module_id/items
url:GET|/files/:file_id/download
```

The last five are for **Import from Canvas**. A key without all of them can't be used to log in, because Canvas refuses scopes the key doesn't have. A student who connected before a scope was added connects again to use it.

### Question service

Quizzes need questions. Without an API key, the server makes simple practice questions offline from the student's material, so the app and the demo work with no account anywhere. With a key, questions come from Claude. When the server starts, it prints which one it uses: `Quiz questions from claude-sonnet-5-5` or `Quiz questions made offline (CUE_QUESTION_API_KEY is not set)`.

To turn on Claude questions:

1. Create an API key in the Anthropic Console (console.anthropic.com → API keys).
2. Put it in `server/.env` as `CUE_QUESTION_API_KEY=...` and restart the server.
3. Check the start-up line says `Quiz questions from ...`, then take a quiz in the app.

Only `CUE_QUESTION_API_KEY` is read. `ANTHROPIC_API_KEY` and any Anthropic login on the computer are ignored, so a developer's own key never sends student material by accident. A quiz sends only the text of the material the student selected, never file names, course names or anything about the student.

| Setting | Default | What it does |
| --- | --- | --- |
| `CUE_QUESTION_API_KEY` | not set (offline questions) | Anthropic API key. Set it to get questions from Claude. |
| `CUE_QUESTION_MODEL` | `claude-sonnet-5-5` | The Claude model asked for questions. |
| `CUE_QUESTION_PROMPT_FILE` | `server/config/question-prompt.md` | The instructions sent with the material. Edit the file, or point this at another, and restart. |
| `CUE_QUESTION_MAX_CHARS` | `30000` | Most characters of material one quiz sends. Longer material is cut, and the app says so. |
| `CUE_QUESTION_MAX_PER_QUIZ` | `10` | Most questions in one quiz (the app offers 3 up to this). Keep it at 3 or more. |
| `CUE_QUESTION_MAX_PER_DAY` | `20` | Quizzes one student can start a day, counted from midnight in their time zone. |

The number settings must be whole numbers of at least 1, or the server won't start. If Claude doesn't answer within 45 seconds, or the key is wrong, the student sees "Cue couldn't make a quiz just now. Try again." and nothing is counted against the daily limit.

## Mock Canvas and Local Canvas

### Mock Canvas

`npm run mock-canvas` (in `server/`) serves the demo data in `seed/local-canvas-seed.yml` and only the parts of Canvas that Cue uses. Dates count from the day the mock starts. Its data lives in memory, so restarting it gives fresh data.

For **Import from Canvas**, Software Engineering has four slide files: one in Files and a module, one only in a module, a PowerPoint file in Files, and one locked (not listed). Database Systems hides its Files tab, so its slides show only through its module. Applied Statistics has none. Downloads go through a second port (the next one, 4001 by default) standing in for Canvas's file store; like the real one, it refuses any request carrying a token.

To see the data Cue reads: `curl -H "Authorization: Bearer maya-demo-token" http://localhost:4000/api/v1/courses`.

### Local Canvas (optional, macOS)

To try Cue against a real Canvas installation running in Docker on a Mac (about 60 GB of disk and an hour or more to set up):

```bash
scripts/local-canvas.sh setup   # first time only
scripts/local-canvas.sh start   # offers to add demo courses and accounts
scripts/local-canvas.sh stop
```

Demo logins are written to `seed/local-canvas-accounts.csv`. The demo data is the mock's (`seed/local-canvas-seed.yml`), slide files and modules included: Software Engineering has a PDF in Files and a module, one only in a module ("only available with link"), a locked one and a PowerPoint file. Database Systems hides its Files tab, and its PDF is in the module "Unit 1". Run `scripts/local-canvas-seed.sh` again at any time to move the dates to today. It adds nothing twice.

To test Cue from a phone against it:

1. `scripts/local-canvas.sh start`, and answer **yes** to ngrok. That writes this Canvas's login settings into `server/.env`, replacing the mock's. It also gives Cue's key in Canvas any permissions a newer Cue needs, such as Import from Canvas's, and makes the ngrok address Canvas's own, so Canvas serves file downloads there and not on `canvas.docker`, which can't be reached through ngrok. Keep that window open.
2. Restart Cue's server. In the app, log in with Canvas as a student from `seed/local-canvas-accounts.csv` (for example `maya.thompson@students.cue.demo`). After the key's permissions change, log out and in again, because an older login doesn't have them.
3. Go through the same checks as with the mock.

To go back to the mock, put its lines back into `server/.env` and restart the server.
