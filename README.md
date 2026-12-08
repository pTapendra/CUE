# Cue

Cue is a study app for university students who use Canvas. It plans the work, tells students when to start it, and tests whether they know it.

The repository has two parts: `server/` (Node.js, Express, SQLite) and `app/` (React Native with Expo, run in **Expo Go** on a phone).

This README is the single guide to the project: how to install and run it from a fresh clone, how to use every feature, and how to change the code. The design and its reasoning are in `Cue Architecture and Design.pdf`; each feature's design, plan and test report are in `docs/`.

**Demo video:** *(add the link here, and check it opens in a private browser window)*

## Contents

1. [What works](#what-works)
2. [Install and run](#install-and-run)
3. [Troubleshooting](#troubleshooting)
4. [Testing with the Docker Canvas](#testing-with-the-docker-canvas)
5. [User's manual](#users-manual)
6. [Developer documentation](#developer-documentation)
7. [Settings reference](#settings-reference)
8. [Mock Canvas](#mock-canvas)

**For reviewers**

| You want to check | Where |
| --- | --- |
| Building and running from a fresh clone | [Install and run](#install-and-run); if the phone can't connect, [Troubleshooting](#troubleshooting) |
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
- Every use case has been tested on a phone against the mock Canvas and the Docker Canvas, with Claude questions. It has not been tested against a school's production Canvas.
- PowerPoint speaker notes, old `.ppt` files and text inside pictures are not read.
- Reminders are notifications the phone schedules itself. A force-stopped app shows none until it is opened again; the in-app inbox always has them.

## Install and run

Cue runs as two programs on your computer, the **Cue server** and the **app's development server (Expo)**, and the app itself runs in **Expo Go** on your phone. The phone has to reach both. Pick one of three routes in step 3; if one fails on your network, another usually works.

### 1. Install

| What | Where | Check |
| --- | --- | --- |
| **Node.js 22** (22.11 or later; 24 works too) | [nodejs.org](https://nodejs.org), the LTS installer | `node -v` |
| **Git** | [git-scm.com](https://git-scm.com) (macOS: it offers to install itself the first time you run `git`) | `git --version` |
| **Expo Go** on the phone, a version that runs **Expo SDK 58** (the current one in the store) | App Store or Google Play | If the app says the project is incompatible, update Expo Go |
| **Python 3 and a C++ build tool**, used once when the database package installs | macOS: `xcode-select --install`<br>Windows: tick "Automatically install the necessary tools" in the Node.js installer, or Visual Studio Build Tools with "Desktop development with C++"<br>Linux: `sudo apt install build-essential python3` | `npm ci` in `server` finishes without errors |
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
   **If this doesn't work** (it stops, complains that port 8081 is in use, or the phone shows old code), use this instead. It picks another port and clears Expo's cache:
   ```bash
   npx expo start --port 8082 -c
   ```
   Use `-c` also after every `git pull`.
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

## Troubleshooting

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
| `npx expo start` doesn't work, or "Port 8081 is being used by another process" | Another Expo or program uses 8081, or Expo's cache is stale | `npx expo start --port 8082 -c` (route c: `npm run usb -- --metro-port 8082` and `npx expo start --localhost --port 8082 -c`) |
| "EADDRINUSE: address already in use :::3000" | Another Cue server (or program) is running | Stop it (Ctrl+C in its window). Or set `PORT=3001` in `server/.env` and type `http://<ip>:3001` in the app |
| `npm run tunnel` says a port is in use | A Cue server or mock Canvas is already running | Stop them: `npm run tunnel` starts its own |
| `npm run tunnel` says the tunnels didn't answer | The network blocks Cloudflare's tunnels, or a `~/.cloudflared/config.yml` exists | Try another network or route c. Move `config.yml` away while testing |
| `npx expo start --tunnel` fails ("ngrok tunnel took too long") | Expo's tunnel service is slow or blocked | Run it again; or use the phone's hotspot for both devices (route a) |
| The app shows old code, or red errors after pulling changes | Expo's cache | `npx expo start -c` |
| "Project is incompatible with this version of Expo Go" | Expo Go is older or newer than SDK 58 | Update Expo Go from the store. This project uses SDK 58 |
| `npm ci` fails with "missing from lock file" | `npm install` changed the lockfile | `git checkout -- package-lock.json`, then `npm ci` again |
| `npm run usb`: "No phone found" or "hasn't allowed this computer" | USB debugging is off, a charge-only cable, or the prompt wasn't accepted | Turn on USB debugging, use a data cable, unlock the phone and tap **Allow** |
| `npm ci` in `server` fails building `better-sqlite3` | No Python or C++ build tool | Install them (step 1), then `npm ci` again |
| The token form says the token is not accepted (mock Canvas) | The demo tokens end in `-demo-token` | Use a token the mock prints, such as `maya-demo-token` |

## Testing with the Docker Canvas

The Docker Canvas is a real Canvas installation with the same demo courses, students and slide files as the mock. Use it for a final check before a demo. It runs on a Mac (about 60 GB of disk; the first setup takes an hour or more), but **only one person needs it**: anyone else can connect their Cue server to it through its ngrok address.

### A. Start the Docker Canvas (on the Mac that has it)

```bash
scripts/local-canvas.sh setup   # first time only
scripts/local-canvas.sh start   # answer "yes" to demo data and "yes" to ngrok (free ngrok account)
```

`start` writes three lines into that Mac's `server/.env` (`CUE_CANVAS_URL=https://….ngrok…`, `CUE_CANVAS_CLIENT_ID=…`, `CUE_CANVAS_CLIENT_SECRET=…`), gives Cue's developer key the permissions it needs, and writes the demo logins to `seed/local-canvas-accounts.csv`. Keep that window open. `scripts/local-canvas.sh stop` stops Canvas.

### B. Point your Cue server at it

1. **On the same Mac:** nothing to do; `start` already wrote the lines.
   **On another computer:** ask for the three `CUE_CANVAS_*` lines and the file `seed/local-canvas-accounts.csv`, and put the lines into your own `server/.env`, replacing any mock Canvas lines. Copy them again whenever the Docker Canvas restarts: the ngrok address changes.
2. For quiz questions from Claude, also set `CUE_QUESTION_API_KEY` (see [Question service](#question-service)).
3. Start the Cue server: `cd server`, `npm run dev`. It should print `Quiz questions from claude-sonnet-5-5` (or "made offline" without a key).
4. Start the app: `cd app`, `npx expo start` (or `npx expo start --port 8082 -c`), and open it in Expo Go.
5. Tap **Log in with Canvas** and sign in with an email and password from `seed/local-canvas-accounts.csv` (for example `maya.thompson@students.cue.demo`). If a page says "You are about to visit…", that is ngrok's notice: tap **Visit Site**.

### C. What to check

| # | Check | Expected |
| --- | --- | --- |
| 1 | Log in with Canvas | Canvas's own login page, then back to Cue |
| 2 | Review screen | The demo courses and items; **Midterm Exam** asks for a date. Give it one about a week away, Save |
| 3 | Sync again | A check mark and no review screen (nothing changed) |
| 4 | Today, Schedule (Day / 3 days / Week), Courses | Items on the right days |
| 5 | Add, edit, set each status, delete an item | All work |
| 6 | Settings → Study times: change a day | Proposed blocks move to fit |
| 7 | A proposed block: Accept, Move, Not this time; Accept all | All work |
| 8 | Move a block to start in 3 minutes and accept it | The Reminders card, then the phone's permission prompt |
| 9 | Wait for the block | "Time to start …"; tapping it opens the block |
| 10 | When it ends | "How did it go?" → **In progress** sets the status |
| 11 | Quiet hours over the next few minutes, then accept a block in them | No pop-up; the bell on Today lists it, "Held back: quiet hours" |
| 12 | Software Engineering → Topics → Add material: a note, For exam: Midterm | Saved |
| 13 | Import from Canvas in Software Engineering | The PDF, the module-only file and the PowerPoint are listed; the locked file is not |
| 14 | Import the PowerPoint → What Cue read | The slides' text in order |
| 15 | Import from Canvas in Database Systems (Files tab hidden) | `Normalization.pdf`, from module "Unit 1" |
| 16 | Upload a PDF from the phone | Saved, with its text |
| 17 | Midterm card → Quiz me, 5 questions | Only the Midterm's material can be chosen; the quiz arrives within 45 s |
| 18 | Answer them | Each shows "From your material" with a real quote |
| 19 | Flag one, with a reason | It doesn't count in the results |
| 20 | Topics tab | Weakest first; unquizzed topics show "Not quizzed yet" |
| 21 | Midterm card | Weak topics, Quiz me, Add material for this exam |
| 22 | A Midterm study block | **Topics to review**, weakest first |
| 23 | Settings → What Cue keeps | Lines on notes, slide text, the question service and reminders |
| 24 | Log out, log in again as the same student | Everything comes back |
| 25 | Log in as another student | Only their own data |

### D. If something fails

| What happens | What to do |
| --- | --- |
| Login or Import from Canvas fails with "Canvas is not responding" | Look at the Cue server's terminal. A download address on `canvas.docker` means Canvas doesn't know its ngrok address: run `scripts/local-canvas.sh start` again on the Docker Mac |
| Every import fails as if the file were locked | The developer key lacks the `/files/:file_id/download` scope. `scripts/local-canvas.sh start` adds it; then log out of Cue and log in again |
| "Cue couldn't make a quiz just now" | The server log says why: a wrong `CUE_QUESTION_API_KEY`, or no answer within 45 seconds. Try again |
| Login says the address is wrong | The ngrok address changed: copy the three `CUE_CANVAS_*` lines again and restart the Cue server |

To go back to the mock Canvas, put the mock's lines back into `server/.env` (see [Mock Canvas](#mock-canvas)) and restart the server.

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
- **Cue server**: the address the app uses. Type another (for example a tunnel's `https://…` address) and tap **Test connection**, or **Reset to automatic**.
- **Disconnect Canvas**: Cue stops reading Canvas. Your schedule and study plans stay.
- **Log out**: signs this phone out.
- **Delete all my data**: removes your account and everything Cue holds for you, on every phone.

### If something goes wrong

| What you see | What to do |
| --- | --- |
| "Cannot reach the Cue server" | The screen says which address it tried and why. Check the server is running, or type another address under **Server address** and tap **Test connection** (see [Troubleshooting](#troubleshooting)). |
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
scripts/                 mock Canvas, tunnels (tunnel.mjs), Android USB (android-usb.mjs), demo files, Docker Canvas scripts (macOS)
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
| `GET /health` | Server is up; answers `{"ok":true,"service":"cue"}` so the app can tell Cue's server from another program |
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
- **Server address:** `src/serverAddress.ts` and `src/config.ts`. An address the student typed (kept on the phone) wins; otherwise `EXPO_PUBLIC_SERVER_URL`; otherwise the computer serving the app (from Expo's host URI) on port 3000. At start-up the app asks `GET /health`, which answers `{"ok":true,"service":"cue"}`; when that fails, `screens/server/ServerProblemScreen.tsx` shows the address tried, why it failed, and a field for another.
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
| Connection scripts | part of the server tests (`connectScripts.test.ts`) | `npm run tunnel` and `npm run usb` start and print the right addresses |

CI (`.github/workflows/ci.yml`) runs the server type check and tests, and the app type check, lint and tests, on every push and pull request.

Tests cover, among others: each use case through the API; another student's data being invisible on every route; the privacy rules (what reaches the question service, the token never leaving the Canvas host); slide reading (damaged, locked, scanned, oversized and renamed files); quiz checks (quotes that aren't in the material are dropped); reminders across midnight, time zones and daylight saving; migrations; and each screen against the fake server.

### Conventions

- **Install with `npm ci`, not `npm install`.** npm 11 has been seen to drop platform-specific entries from the lockfiles when installing, which then stops the tests from starting. When you add a package, check that the lockfile diff only adds lines.
- `better-sqlite3` runs Node's native build tool on install even though it ships prebuilt binaries, so a machine needs Python and a C++ build tool (see [Install](#1-install)).
- One feature per branch. Write the design in `docs/superpowers/specs/`, the plan in `docs/superpowers/plans/`, and a report in `docs/reports/` when it is done.
- Commit messages are plain sentences saying what changed for the student or developer.
- Keep the privacy rules in section 1. Any change that sends data off the server, or reads new data from Canvas, also updates **What Cue keeps** (`app/src/screens/settings/WhatCueKeepsScreen.tsx`).

### Known limits for developers

- Reminders are local notifications scheduled by the app (Expo Go on Android can't receive remote push). Android may deliver a few minutes late; a force-stopped app shows nothing until it is opened; the inbox covers both.
- PowerPoint speaker notes, old `.ppt` files and text inside pictures are not read.
- The automated tests use a stand-in for the question service; real Claude questions have been checked by hand on a phone. Check again after changing the prompt or the model.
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
- **With the mock Canvas:** see [Mock Canvas](#mock-canvas).
- **With the Docker Canvas:** see [Testing with the Docker Canvas](#testing-with-the-docker-canvas).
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

## Mock Canvas

To work on Cue without installing Canvas (no Docker, almost no disk), run the mock Canvas. It serves the demo data in `seed/local-canvas-seed.yml` and only the parts of Canvas that Cue uses. It runs on macOS, Windows and Linux after `npm ci` in `server`:

```bash
cd server
npm run mock-canvas         # prints the lines for server/.env, and the demo tokens
```

- **Log in with Canvas:** put the four lines it prints into `server/.env` and restart the server. **Log in with Canvas** then lists the demo students: tap one. The address in `CUE_CANVAS_URL` is your computer's network address, so it changes when you change Wi-Fi. Through a tunnel, `npm run tunnel` starts the mock for you with the tunnel's addresses.
- **The token form instead:** leave the `CUE_CANVAS_*` lines out, keep `CUE_ALLOW_INSECURE_CANVAS=1`, and in the app tap **Connect Canvas** with the address `http://localhost:4000` and a token such as `maya-demo-token`. The address is `localhost` because the Cue server, not the phone, talks to Canvas, so the phone only has to reach the Cue server.
- Dates count from the day the mock starts, and its data lives in memory: restarting it gives fresh data.

For **Import from Canvas**, Software Engineering has four slide files: one in Files and a module, one only in a module, a PowerPoint file in Files, and one locked (not listed). Database Systems hides its Files tab, so its slides show only through its module. Applied Statistics has none. Downloads go through a second port (the next one, 4001 by default) standing in for Canvas's file store; like the real one, it refuses any request carrying a token.

To see what Cue reads: `curl -H "Authorization: Bearer maya-demo-token" http://localhost:4000/api/v1/courses`.
