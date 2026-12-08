# Cue

Cue is a study app for university students who use Canvas. It plans the work, tells students when to start it, and tests whether they know it.

The repository has two parts: `server/` (Node.js, Express, SQLite) and `app/` (React Native with Expo).

## Quick start for graders

Cue runs as two programs on your computer, the **Cue server** and the **app's development server (Expo)**, and the app itself runs in **Expo Go** on your phone. The phone has to reach both. Pick one of three routes below. If one fails on your network, another usually works.

### 1. Install

| What | Where | Check |
| --- | --- | --- |
| **Node.js 22** (22.11 or later; 24 works too) | [nodejs.org](https://nodejs.org), the LTS installer | `node -v` |
| **Git** | [git-scm.com](https://git-scm.com) (macOS: it offers to install itself the first time you run `git`) | `git --version` |
| **Expo Go** on the phone, a version that runs **Expo SDK 58** (the current one in the store) | App Store or Google Play | If the app says the project is incompatible, update Expo Go |
| Route b only: **cloudflared** (no account needed) | macOS: `brew install cloudflared`<br>Windows: `winget install --id Cloudflare.cloudflared`, then open a new terminal | `cloudflared --version` |
| Route c only: **adb** (Android platform tools) | macOS: `brew install --cask android-platform-tools`<br>Windows: `winget install --id Google.PlatformTools`, then open a new terminal | `adb version` |

On Windows, use **PowerShell**. Commands are the same on macOS and Windows unless the table says otherwise.

### 2. Set up (once)

```bash
git clone https://github.com/pTapendra/CUE.git cue
cd cue/server
npm ci
cd ../app
npm ci
cd ..
```

Use `npm ci`, not `npm install`: it installs exactly the tested versions.

Then make the server's settings file. It works as it is; the key keeps Canvas logins working across restarts.

| | macOS | Windows (PowerShell) |
| --- | --- | --- |
| Copy the file | `cp server/.env.example server/.env` | `Copy-Item server\.env.example server\.env` |
| Make a key | `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` | the same |

Paste the key after `CUE_SECRET_KEY=` in `server/.env`.

### 3. Run it: pick a route

| Route | Use it when | Needs |
| --- | --- | --- |
| **a. Same Wi-Fi** | Phone and computer on the same home or office Wi-Fi | Nothing more |
| **b. Tunnel** | Campus, guest or hotel Wi-Fi (they often keep devices from seeing each other), a VPN, or when route a fails | Internet, cloudflared |
| **c. USB cable** | Android phone, and no usable Wi-Fi | adb, a data cable |

Each route uses two or three terminal windows. Leave them open while you use the app; Ctrl+C stops each.

#### Route a: same Wi-Fi

1. **Terminal 1, the Cue server:**
   ```bash
   cd server
   npm run dev
   ```
   It prints `Cue server listening on http://localhost:3000`, then the addresses a phone can use, such as `http://192.168.1.20:3000`.
2. **Terminal 2, the app:**
   ```bash
   cd app
   npx expo start
   ```
3. **Open the app:** scan the QR code: on iPhone with the Camera app, on Android with Expo Go's "Scan QR code". The app finds the server by itself.
4. **The first time**, allow what the computer and phone ask:
   - macOS: "Do you want the application node to accept incoming network connections?" → **Allow**.
   - Windows: "Windows Defender Firewall has blocked some features of Node.js" → tick **Private networks** → **Allow access**.
   - iPhone: "Expo Go would like to find and connect to devices on your local network" → **Allow**.
5. **Optional, demo Canvas data:** in Terminal 3, run `cd server` then `npm run mock-canvas`. Put the four lines it prints into `server/.env`, then restart the server (Ctrl+C in Terminal 1, then `npm run dev`). In the app, **Log in with Canvas** shows demo students: tap one.

If the app says **Cannot reach the Cue server**, open `http://<the address the server printed>/health` in the **phone's browser**. If that doesn't show `{"ok":true,"service":"cue"}`, the network or firewall is in the way: see Troubleshooting, or use route b.

#### Route b: tunnel

1. **Terminal 1, the Cue server and mock Canvas through tunnels** (instead of `npm run dev`):
   ```bash
   cd server
   npm run tunnel
   ```
   After a few seconds it prints a box with **Cue server: https://….trycloudflare.com** and the mock Canvas's address. It starts the server and the mock itself, so don't run them separately.
2. **Terminal 2, the app through Expo's tunnel:**
   ```bash
   cd app
   npx expo start --tunnel
   ```
   The first time, it asks to install `@expo/ngrok`: answer **y**. No account is needed.
3. **Open the app** by scanning the QR code, as in route a.
4. The app says **Cannot reach the Cue server** (through a tunnel it can't guess the address). Under **Server address**, type the `https://….trycloudflare.com` address from Terminal 1, then tap **Test connection**. The phone remembers it.
5. **Log in with Canvas** opens the mock Canvas on the phone: tap a demo student. Import from Canvas downloads through the tunnels too.

The tunnel addresses change every time `npm run tunnel` starts. Type the new one in **Settings → Cue server**. **Reset to automatic** goes back to route a.

#### Route c: Android on a USB cable

1. On the phone, turn on **Developer options** (Settings → About phone → tap **Build number** 7 times), then **USB debugging** in Developer options.
2. Plug the phone in with a data cable, and tap **Allow** on "Allow USB debugging?".
3. **Terminal 1:**
   ```bash
   cd server
   npm run usb
   ```
   It forwards the phone's ports 8081, 3000, 4000 and 4001 to the computer. Run it again whenever the phone is plugged in again.
4. **Optional, demo Canvas:** put these lines in `server/.env`, and run `npm run mock-canvas` in another terminal (in `server`):
   ```
   CUE_CANVAS_URL=http://localhost:4000
   CUE_CANVAS_CLIENT_ID=cue-mock
   CUE_CANVAS_CLIENT_SECRET=cue-mock-secret
   CUE_ALLOW_INSECURE_CANVAS=1
   ```
5. **Terminal 1 again:** `npm run dev`.
6. **Terminal 2:**
   ```bash
   cd app
   npx expo start --localhost
   ```
   Press **a**: Expo Go opens the app on the phone. The app looks for the server at `http://127.0.0.1:3000` on the phone, which the cable forwards to the computer.

iPhones can't use this route in Expo Go. Use a or b.

### Troubleshooting

First, check which of the two problems it is:
- **"Could not connect to development server"**, or Expo Go's red or white error page: the phone can't reach **Expo** (the app's code never loaded).
- **"Cannot reach the Cue server"**, on Cue's own screen, with the address it tried and why: the app loaded, but can't reach the **Cue server**.

| Symptom | Cause | Fix |
| --- | --- | --- |
| "Could not connect to development server" | The phone can't reach Expo (port 8081) on the computer | Same Wi-Fi as the computer? Firewall (below)? Otherwise `npx expo start --tunnel` (route b) or the cable (route c) |
| "Cannot reach the Cue server … No answer within 6 seconds" | The network or a firewall drops the connection | Firewall (below); campus Wi-Fi (below); or use a tunnel (route b) |
| "Cannot reach the Cue server … refused, or the address could not be found" | The server isn't running, or the address or port is wrong | Is Terminal 1 running `npm run dev`? Compare the address with the one the server printed |
| "Cannot reach the Cue server … Something answered (HTTP …), but it isn't the Cue server" | Another program uses port 3000, or the address points to Expo (8081) or the mock (4000) | Use the address ending in `:3000`. If another program has port 3000, see "port in use" |
| It works on the computer's browser, not the phone's: `http://<ip>:3000/health` | **Firewall** | macOS: System Settings → Network → Firewall → Options → allow **node**. Windows: Settings → Network & internet → Wi-Fi → your network → **Private network**, then allow Node.js when asked (or, as administrator: `netsh advfirewall firewall add rule name="Cue" dir=in action=allow protocol=TCP localport=3000,4000,4001,8081`) |
| Nothing from the phone reaches the computer, even with the firewall off | **Campus, guest or hotel Wi-Fi** keeps devices apart ("client isolation") | Route b (tunnel), or a phone hotspot with the computer on it, or route c |
| Worked before, fails with the **VPN** on | A VPN on the computer or phone takes over the traffic or changes the address | Turn the VPN off on both, or use route b |
| The QR code or the server shows an address the phone can't reach (`172.x`, `192.168.56.x`, a VPN's) | **Several network adapters**: Docker, a virtual machine or a VPN came first | Use the Wi-Fi adapter's address: macOS `ipconfig getifaddr en0`; Windows `ipconfig` → "Wireless LAN adapter Wi-Fi" → IPv4 Address. It usually starts like the phone's (Wi-Fi settings on the phone). Start Expo with it: macOS `REACT_NATIVE_PACKAGER_HOSTNAME=192.168.1.20 npx expo start`, Windows `$env:REACT_NATIVE_PACKAGER_HOSTNAME="192.168.1.20"; npx expo start`. In the app, type `http://192.168.1.20:3000` under Server address |
| iPhone: nothing on the local network works, even the health page in Expo Go | Expo Go isn't allowed on the local network | iPhone Settings → Privacy & Security → Local Network → turn on **Expo Go** |
| "Port 8081 is being used by another process" | Another Expo or program uses 8081 | Answer **y** to use another port, or `npx expo start --port 8082` (route c: `npm run usb -- --metro-port 8082` and `npx expo start --localhost --port 8082`) |
| "EADDRINUSE: address already in use :::3000" | Another Cue server (or program) is running | Stop it (Ctrl+C in its window). Or set `PORT=3001` in `server/.env` and type `http://<ip>:3001` in the app |
| `npm run tunnel` says a port is in use | A Cue server or mock Canvas is already running | Stop them: `npm run tunnel` starts its own |
| `npm run tunnel` says the tunnels didn't answer | The network blocks Cloudflare's tunnels, or a `~/.cloudflared/config.yml` exists | Try another network or route c. Move `config.yml` away while testing |
| `npx expo start --tunnel` fails ("ngrok tunnel took too long") | Expo's tunnel service is slow or blocked | Run it again; or use the phone's hotspot for both devices (route a) |
| The app shows old code, or red errors after pulling changes | Expo's cache | `npx expo start -c` |
| "Project is incompatible with this version of Expo Go" | Expo Go is older or newer than SDK 58 | Update Expo Go from the store. This project uses SDK 58 |
| `npm ci` fails with "missing from lock file" | `npm install` changed the lockfile | `git checkout -- package-lock.json`, then `npm ci` again |
| `npm run usb`: "No phone found" or "hasn't allowed this computer" | USB debugging is off, a charge-only cable, or the prompt wasn't accepted | Turn on USB debugging, use a data cable, unlock the phone and tap **Allow** |

## Run the server

The [quick start](#quick-start-for-graders) above has the commands for each way to connect a phone. In short:

```bash
cd server
npm ci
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
npm ci
npm start                   # shows a QR code
```

Scan the QR code (iPhone: Camera app; Android: inside Expo Go). The app finds the server on the same computer. If it can't reach it, it shows the address it tried, why it failed, and a field for another address, which the phone keeps (Settings → Cue server changes it, or resets it to automatic). To build the app with another server address, copy `app/.env.example` to `app/.env` and set `EXPO_PUBLIC_SERVER_URL`.

If the phone can't connect, see [Troubleshooting](#troubleshooting).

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

It runs on macOS, Windows and Linux, after `npm ci` in `server`. Put the four lines it prints into `server/.env` and restart the server. Through a tunnel, `npm run tunnel` starts it for you, with the tunnel's addresses. **Log in with Canvas** then lists the demo students: tap one. To try the token form instead, leave the `CUE_CANVAS_*` lines out and use a student's first name in lowercase (`maya`, `liam`, ...) as the token. The address in `CUE_CANVAS_URL` changes when you change Wi-Fi, and dates count from the day the mock starts. Before a release, test once against a real Canvas.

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
