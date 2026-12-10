# Cue

Cue is a study app for university students who use Canvas. It plans the work, tells students when to start it, and tests whether they know it.

The repository has two parts: `server/` (Node.js, Express, SQLite) and `app/` (React Native with Expo).

## Documentation

- **This README**: how to install, run and test Cue.
- **[User guide](docs/USER_GUIDE.md)**: a first walkthrough for students, from logging in to finding your weakest topic.
- **[User's manual](docs/USER_MANUAL.md)**: every screen, setting and message in detail, with troubleshooting and known limits.
- **[Developer guide](DEVELOPING.md)**: how the design maps to the code, how a request travels through it, and how to add an endpoint or change a rule.
- **[Architecture and design](<Cue Architecture and Design.pdf>)**: the subsystems, design decisions and patterns. Each feature's design spec and plan are in [docs/superpowers](docs/superpowers).

## Requirements

- Node.js 22 or later
- **Expo Go** on your phone (App Store or Google Play), on the same Wi-Fi as your computer
- An **Expo account** (free, at expo.dev): Expo Go opens the app only when you're signed in on the phone and on the computer

## Quick start

From nothing to Cue on your phone, with a local Canvas on a Mac:

1. Get the code: `git clone git@github.com:pTapendra/CUE.git`, then `cd CUE`.
2. Install Canvas, once (an hour or more): `scripts/local-canvas.sh setup`. Canvas's own setup asks for an admin email and password.
3. Start Canvas: `scripts/local-canvas.sh start`. Answer **yes** to the demo data and **yes** to ngrok (the first time, paste your ngrok authtoken). Keep this window open.
4. In a second terminal, start the server: `cd server`, `npm install`, `npm run dev`. Step 3 already wrote `server/.env`.
5. In a third terminal, start the app: `cd app`, `npm install`, `npx expo login`, `npm start`. Sign in to Expo Go on the phone with the same account, then scan the QR code.
6. In the app, tap **Log in with Canvas** and log in as `maya.thompson@students.cue.demo`, password `maya-cue2026`.

Next time, only steps 3 to 5, without `npm install` and `npx expo login`. No Docker? Use the [Mock Canvas](#mock-canvas-optional) in place of steps 2 and 3.

## Local Canvas

To try Cue without a school's Canvas, run Canvas in Docker on a Mac.

`setup` installs Docker Desktop, git and ngrok if they're missing (after asking). You need:

- About 60 GB free for Docker, or an external drive
- Docker's memory limit set to 8 GB (`setup` tells you if it isn't)
- A free ngrok account, to reach Canvas from a phone

Commands:

- `scripts/local-canvas.sh setup`: installs Canvas in Docker (first time only; an hour or more)
- `scripts/local-canvas.sh start`: starts Canvas; offers demo data, then ngrok for a phone
- `scripts/local-canvas.sh stop`: stops Canvas
- `scripts/local-canvas-seed.sh`: loads the demo data into Canvas, dated from today (Canvas must be running; safe to run again, it adds nothing twice)

Demo data (courses, students, assignments and slide files) is in `seed/local-canvas-seed.yml`:

1. The first `start` offers to add it: answer **yes** (it runs the seed script for you).
2. Login credentials are in `seed/local-canvas-accounts.csv`.
3. To move the dates to today, or after editing the demo data, run `scripts/local-canvas-seed.sh`.

To test Cue from a phone against it:

1. `scripts/local-canvas.sh start`, and answer **yes** to ngrok. Keep that window open. It sets these in `server/.env` (creating the file if needed):

   - `CUE_CANVAS_URL`: the ngrok address
   - `CUE_CANVAS_CLIENT_ID` and `CUE_CANVAS_CLIENT_SECRET`: Cue's developer key in this Canvas
   - `CUE_SECRET_KEY`, only if it's empty

   It also gives Cue's key any permissions a newer Cue needs, and makes the ngrok address Canvas's own so file downloads work through ngrok.
2. In the app, log in with Canvas as a student from `seed/local-canvas-accounts.csv` (for example `maya.thompson@students.cue.demo`). If you logged in with an older version of Cue, log out and in again.

## Run the server

```bash
cd server
npm install
cp -n .env.example .env     # only if there's no .env yet
npm run dev                 # http://localhost:3000
```

Set `CUE_SECRET_KEY` in `server/.env` to a key made with: (Note: if you already used `scripts/local-canvas.sh start`this should be automatically set)

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Without it, saved Canvas logins stop working when the server restarts.

To turn on **Log in with Canvas**, also set `CUE_CANVAS_URL`, `CUE_CANVAS_CLIENT_ID` and `CUE_CANVAS_CLIENT_SECRET` (all three or none) from a Canvas developer key. Without them, students connect with a Canvas access token instead. For a local Canvas, `scripts/local-canvas.sh start` sets all three for you (see [Local Canvas](#local-canvas)).

The developer key needs these scopes, and only these (Cue only reads):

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

The last five are for **Import from Canvas**. The last one lets Cue download a file with its token, which Canvas needs when it leaves the verifier out of file addresses; without it, every import fails as if the file were locked. A key without all of them can't be used to log in: Canvas refuses scopes the key doesn't have. A student who connected before they were added connects again to use it.

## Question service

Quizzes need questions. Without an API key, the server makes simple practice questions offline from the student's material, so the app and the demo work with no account anywhere. With a key, questions come from Claude. When the server starts, it prints which one it uses: `Quiz questions from claude-sonnet-5-5` or `Quiz questions made offline (CUE_QUESTION_API_KEY is not set)`.

To turn on Claude questions:

1. Create an API key in the Anthropic Console (console.anthropic.com → API keys).
2. Put it in `server/.env` as `CUE_QUESTION_API_KEY=...` and restart the server.
3. Check the start-up line says `Quiz questions from ...`, then take a quiz in the app.

Only `CUE_QUESTION_API_KEY` is read. `ANTHROPIC_API_KEY` and any Anthropic login on the computer are ignored, so a developer's own key never sends student material by accident. A quiz sends only the text of the material the student selected, never file names, course names or anything about the student.

| Setting                       | Default                              | What it does                                                                                   |
| ----------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `CUE_QUESTION_API_KEY`      | not set (offline questions)          | Anthropic API key. Set it to get questions from Claude.                                        |
| `CUE_QUESTION_MODEL`        | `claude-sonnet-5-5`                | The Claude model asked for questions.                                                          |
| `CUE_QUESTION_PROMPT_FILE`  | `server/config/question-prompt.md` | The instructions sent with the material. Edit the file, or point this at another, and restart. |
| `CUE_QUESTION_MAX_CHARS`    | `30000`                            | Most characters of material one quiz sends. Longer material is cut, and the app says so.       |
| `CUE_QUESTION_MAX_PER_QUIZ` | `10`                               | Most questions in one quiz (the app offers 3 up to this). Keep it at 3 or more.                |
| `CUE_QUESTION_MAX_PER_DAY`  | `20`                               | Quizzes one student can start a day, counted from midnight in their time zone.                 |

The number settings must be whole numbers of at least 1, or the server won't start. If Claude doesn't answer within 45 seconds, or the key is wrong, the student sees "Cue couldn't make a quiz just now. Try again." and nothing is counted against the daily limit.

## Run the app

With the server running, in a second terminal:

```bash
cd app
npm install
npx expo login              # once: sign in with your Expo account
npm start                   # shows a QR code
```

Sign in to Expo Go on the phone with the same account, or Expo Go won't open the app.

Scan the QR code (iPhone: Camera app; Android: Expo Go). For a server on another computer, set `EXPO_PUBLIC_SERVER_URL` in `app/.env`.

Phone can't connect? Allow Node on port 3000 in your firewall, or use `npx expo start --tunnel` with `EXPO_PUBLIC_SERVER_URL` set.

## Run the tests

```bash
cd server && npm test
cd ../app && npm test
```

## Mock Canvas (optional)

To work on Cue without installing Canvas (no Docker, almost no disk), run the mock Canvas. It serves the demo data in `seed/local-canvas-seed.yml` and only the parts of Canvas that Cue uses:

```bash
cd server
npm run mock-canvas         # prints the lines for server/.env
```

Put the four lines it prints into `server/.env` and restart the server. **Log in with Canvas** then lists the demo students: tap one. To try the token form instead, leave the `CUE_CANVAS_*` lines out and use a student's first name in lowercase followed by `-mock-token` (`maya-mock-token`, `liam-mock-token`, ...) as the token; the mock prints them all. The address in `CUE_CANVAS_URL` changes when you change Wi-Fi, and dates count from the day the mock starts. Before a release, test once against a real Canvas.

For **Import from Canvas**, Software Engineering has four slide files: one in Files and a module, one only in a module, a PowerPoint file in Files, and one locked (not listed). Database Systems hides its Files tab, so its slides (a PDF and a PowerPoint file) show only through its modules. Applied Statistics, Operating Systems and Linear Algebra each have a PDF and a PowerPoint file; Operating Systems has one more PDF, only in a module. Downloads go through a second port (the next one, 4001 by default) standing in for Canvas's file store; like the real one, it refuses any request carrying a token.
