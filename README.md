# Cue

Cue is a study app for university students who use Canvas. It plans the work, tells students when to start it, and tests whether they know it.

The repository has two parts: `server/` (Node.js, Express, SQLite) and `app/` (React Native with Expo, run in **Expo Go** on a phone).

| Document | For |
| --- | --- |
| This README | Installing and running Cue from a fresh clone |
| [User guide](docs/user-guide.md) | Using every feature of the app |
| [Developer guide](docs/developer-guide.md) | Changing the code: architecture, code map, API, tests |
| `Cue Architecture and Design.pdf` | The design and its reasoning |
| [`docs/reports/`](docs/reports) | What each feature delivered and how it was tested |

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

## Quick start (from a fresh clone)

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

Then follow the [user guide](docs/user-guide.md) to try each use case. Software Engineering has slide files for **Import from Canvas**.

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

## Run the tests

```bash
cd server && npm test && npm run typecheck
cd ../app && npm test && npm run typecheck && npm run lint
```

CI runs the same on every push. See the [developer guide](docs/developer-guide.md#8-tests) for what they cover.

## Server settings

All settings go in `server/.env`. Only `CUE_SECRET_KEY` is needed.

| Setting | Default | What it does |
| --- | --- | --- |
| `PORT` | `3000` | The server's port |
| `CUE_DB_FILE` | `cue.db` | The SQLite database file |
| `CUE_SECRET_KEY` | a temporary key | 32 random bytes, base64. Encrypts Canvas tokens. Without it, saved Canvas logins stop working when the server restarts. |
| `CUE_ALLOW_INSECURE_CANVAS` | off | `1` allows an `http://` or local Canvas address (the mock). Leave off for a real Canvas. |
| `CUE_CANVAS_URL`, `CUE_CANVAS_CLIENT_ID`, `CUE_CANVAS_CLIENT_SECRET` | not set | All three turn on **Log in with Canvas** (see below). Without them, students use the token form. |
| `CUE_QUESTION_*` | see [Question service](#question-service) | Quiz questions |

### Log in with Canvas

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

## Mock Canvas

`npm run mock-canvas` (in `server/`) serves the demo data in `seed/local-canvas-seed.yml` and only the parts of Canvas that Cue uses. Dates count from the day the mock starts. Its data lives in memory, so restarting it gives fresh data.

For **Import from Canvas**, Software Engineering has four slide files: one in Files and a module, one only in a module, a PowerPoint file in Files, and one locked (not listed). Database Systems hides its Files tab, so its slides show only through its module. Applied Statistics has none. Downloads go through a second port (the next one, 4001 by default) standing in for Canvas's file store; like the real one, it refuses any request carrying a token.

To see the data Cue reads: `curl -H "Authorization: Bearer maya-demo-token" http://localhost:4000/api/v1/courses`.

## Local Canvas (optional, macOS)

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
