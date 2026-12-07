# Cue

Cue is a study app for university students who use Canvas. It plans the work, tells students when to start it, and tests whether they know it.

The repository has two parts: `server/` (Node.js, Express, SQLite) and `app/` (React Native with Expo).

## Requirements

- Node.js 22 or later
- **Expo Go** on your phone (App Store or Google Play), on the same Wi-Fi as your computer

## Run the server

```bash
cd server
npm install
cp .env.example .env
npm run dev                 # http://localhost:3000
```

Set `CUE_SECRET_KEY` in `server/.env` to a key made with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Without it, saved Canvas logins stop working when the server restarts.

To turn on **Log in with Canvas**, also set `CUE_CANVAS_URL`, `CUE_CANVAS_CLIENT_ID` and `CUE_CANVAS_CLIENT_SECRET` (all three or none) from a Canvas developer key. Without them, students connect with a Canvas access token instead. For a local Canvas, `scripts/local-canvas.sh start` sets all three for you (see [Local Canvas](#local-canvas-optional)).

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

| Setting | Default | What it does |
| --- | --- | --- |
| `CUE_QUESTION_API_KEY` | not set (offline questions) | Anthropic API key. Set it to get questions from Claude. |
| `CUE_QUESTION_MODEL` | `claude-sonnet-5-5` | The Claude model asked for questions. |
| `CUE_QUESTION_PROMPT_FILE` | `server/config/question-prompt.md` | The instructions sent with the material. Edit the file, or point this at another, and restart. |
| `CUE_QUESTION_MAX_CHARS` | `30000` | Most characters of material one quiz sends. Longer material is cut, and the app says so. |
| `CUE_QUESTION_MAX_PER_QUIZ` | `10` | Most questions in one quiz (the app offers 3 up to this). Keep it at 3 or more. |
| `CUE_QUESTION_MAX_PER_DAY` | `20` | Quizzes one student can start a day, counted from midnight in their time zone. |

The number settings must be whole numbers of at least 1, or the server won't start. If Claude doesn't answer within 45 seconds, or the key is wrong, the student sees "Cue couldn't make a quiz just now. Try again." and nothing is counted against the daily limit.

## Run the app

With the server running, in a second terminal:

```bash
cd app
npm install
npm start                   # shows a QR code
```

Scan the QR code (iPhone: Camera app; Android: inside Expo Go). The app finds the server on the same computer. To use a server elsewhere, copy `app/.env.example` to `app/.env` and set `EXPO_PUBLIC_SERVER_URL`.

If the phone can't connect, try `npx expo start --tunnel`, and check that your firewall allows Node on port 3000.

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

Put the four lines it prints into `server/.env` and restart the server. **Log in with Canvas** then lists the demo students: tap one. To try the token form instead, leave the `CUE_CANVAS_*` lines out and use a student's first name in lowercase (`maya`, `liam`, ...) as the token. The address in `CUE_CANVAS_URL` changes when you change Wi-Fi, and dates count from the day the mock starts. Before a release, test once against a real Canvas.

For **Import from Canvas**, Software Engineering has four slide files: one in Files and a module, one only in a module, a PowerPoint file in Files, and one locked (not listed). Database Systems hides its Files tab, so its slides show only through its module. Applied Statistics has none. Downloads go through a second port (the next one, 4001 by default) standing in for Canvas's file store; like the real one, it refuses any request carrying a token.

## Local Canvas (optional)

To try Cue without a school's Canvas, run Canvas in Docker on a Mac:

```bash
scripts/local-canvas.sh setup   # first time only; takes an hour or more
scripts/local-canvas.sh start   # offers to add demo courses and accounts
scripts/local-canvas.sh stop
```

Demo logins are written to `seed/local-canvas-accounts.csv`. The demo data is the mock's (`seed/local-canvas-seed.yml`), slide files and modules included: Software Engineering has a PDF in Files and a module, one only in a module ("only available with link"), a locked one and a PowerPoint file. Database Systems hides its Files tab, and its PDF is in the module "Unit 1". Run `scripts/local-canvas-seed.sh` again at any time to move the dates to today. It adds nothing twice.

To test Cue from a phone against it:

1. `scripts/local-canvas.sh start`, and answer **yes** to ngrok. That writes this Canvas's login settings into `server/.env`, replacing the mock's. It also gives Cue's key in Canvas any permissions a newer Cue needs, such as Import from Canvas's, and makes the ngrok address Canvas's own, so Canvas serves file downloads there and not on `canvas.docker`, which can't be reached through ngrok. Keep that window open.
2. Restart Cue's server. In the app, log in with Canvas as a student from `seed/local-canvas-accounts.csv` (for example `maya.thompson@students.cue.demo`). After the key's permissions change, log out and in again, because an older login doesn't have them.
3. Go through the same checks as with the mock.

To go back to the mock, put its lines back into `server/.env` and restart the server.
