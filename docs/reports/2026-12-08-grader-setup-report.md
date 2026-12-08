# Connecting a phone reliably: final report

**Branch:** `grader-setup`, made from `main`, pushed, and not merged into `main`.
**Checks at the last commit:** 368 server tests, 437 app tests and 87 shell tests pass. Typecheck is clean (server and app), and lint shows only the 2 warnings that predate this work.

Our instructor could build and run Cue from a fresh clone, but Expo Go on their phone couldn't connect to the Cue server. The app then said only "Cannot reach the Cue server", with no address, no reason and no way to change it. Graders use their own phones on their own networks, so this work makes the phone route reliable, gives three ways to connect, and documents them.

## What has been done

### 1. The app says why, and lets the phone use another address
- **At start-up**, the app first asks the server's `/health`. It gives up after 6 seconds, where before it could wait a minute or more.
- **When that fails**, a "Cannot reach the Cue server" screen shows:
  - the address it tried
  - why it failed:
    - **no answer in time**: the network or a firewall drops the connection
    - **refused or not found**: the server isn't running, or the address is wrong
    - **something answered that isn't Cue**: the wrong port, or another program
  - how to check from the phone's browser (`…/health` shows `{"ok":true,"service":"cue"}`)
  - **Try again**
  - a **Server address** field with **Test connection**
- **Typed addresses:** an address like `192.168.1.20` becomes `http://192.168.1.20:3000`, and `abc.trycloudflare.com` becomes `https://abc.trycloudflare.com`. Anything else is refused with an example.
- **Saving:** only an address where Cue's server answers is saved. It is saved on the phone and wins over the automatic address at every launch.
- **Settings → Cue server** shows the address in use and whether it is automatic or typed, the same field, and **Reset to automatic**.
- **Expo's tunnel:** when Expo runs through a tunnel, the automatic address can't work, so the screen says to type the tunnel address.
- **The server** now names itself in `/health` (`"service": "cue"`). At start-up it prints the addresses a phone on the same network can use.

### 2. Three ways to connect

| Route | Commands | What it covers |
| --- | --- | --- |
| **a. Same Wi-Fi** | `npm run dev`, `npx expo start` | Home or office Wi-Fi |
| **b. Tunnel** | `npm run tunnel` (in `server`), `npx expo start --tunnel` | Campus, guest or hotel Wi-Fi that keeps devices apart, VPNs, anywhere with internet |
| **c. USB cable** (Android) | `npm run usb` (in `server`), `npx expo start --localhost` | No usable Wi-Fi |

**Route b, `npm run tunnel`:**
- It uses Cloudflare quick tunnels, which need **no account**, only the `cloudflared` program (`brew install cloudflared`, or `winget install --id Cloudflare.cloudflared`).
- It starts Cue's server and the mock Canvas itself, each behind an https tunnel, and tells them their tunnel addresses. It never changes `server/.env`.
- It waits until each tunnel really answers, then prints the address to type into the app. Ctrl+C stops everything.
- With `-- --no-canvas`, it leaves Canvas to the settings in `server/.env`.
- Expo's own tunnel (`--tunnel`) also needs no account. The first time, it installs `@expo/ngrok` after asking.

**The mock Canvas through tunnels:**
- Log in with Canvas opens the mock on the phone, so the mock needs a tunnel too.
- Its file links, next-page links and download redirects now use its tunnel addresses. Downloads use the file store's own tunnel, so Cue's token still never reaches the store.

**Route c, `npm run usb`:**
- It checks that one phone is connected and has allowed the computer.
- It forwards ports 8081 (Expo), 3000 (Cue), 4000 and 4001 (the mock Canvas and its file store) with `adb reverse`.
- It prints the lines for `server/.env`.

**The mock Canvas on Windows:** it used to read its seed file with Ruby, which Windows doesn't have. It now uses the `yaml` package, a new server dev dependency with no dependencies of its own, and gives the same data as before.

### 3. README
- **Quick start for graders**, at the top:
  - what to install: Node 22, Git, and Expo Go for SDK 58, plus cloudflared or adb for routes b and c
  - the set-up, with `npm ci`
  - routes a, b and c, with exact commands for macOS and Windows (PowerShell)
- **Troubleshooting**, from symptom to cause to fix. It covers:
  - Expo's "Could not connect to development server" compared with Cue's "Cannot reach the Cue server"
  - each of Cue's three reasons
  - firewalls on macOS and Windows (including the `netsh` rule)
  - campus Wi-Fi isolation, and VPNs
  - several network adapters: which address to pick, and `REACT_NATIVE_PACKAGER_HOSTNAME`
  - the health page in the phone's browser
  - iPhone's Local Network permission for Expo Go
  - ports in use (`--port 8082`, `PORT=3001`)
  - the cache (`-c`), and Expo Go's version
  - tunnel and adb problems, and a broken lockfile
- The "Run the server" and "Run the app" sections now use `npm ci` and point to the quick start.

### 4. Fresh-clone run
I made a new folder, cloned `grader-setup`, and followed only the README. Results:

| Step | Result |
| --- | --- |
| `npm ci` in `server` and `app` | Works. Every platform package and `yaml` installed. The lockfile only gained `yaml`: the entries npm 11 drops were kept |
| `npm test` in both | 368 and 437 pass |
| `server/.env` from the example, with a key | Works |
| `npm run dev` | Prints `Cue server listening on http://localhost:…` and the network address. `/health` answers there |
| `npm run mock-canvas`, its lines pasted at the end of `server/.env`, server restarted | Works: login, a sync (20 new items), the file list, and a PDF and a PowerPoint imported |
| `npx expo start` | The manifest says SDK 58 with this computer's address. The Android bundle builds (6.2 MB) and contains the new screens |
| `npx expo start --localhost` | The app's address becomes `127.0.0.1`, which `npm run usb` forwards |
| `npm run tunnel` and `npm run usb`, with no cloudflared or phone | Clear messages saying what to install or do. The tunnel command also refuses to start when port 3000 is taken |

Fixed because of the run:
- On Windows, the tunnel and USB commands could have silently done nothing, because of how they compared file paths.
- The README now says where the app looks for the server over a cable.

Two differences from a grader's run:
- Port 3200 instead of 3000, because the developer's own server was running. This is the README's "port in use" fix.
- Expo on a spare port, because port 8081 was taken.

## What works on each route

| | Tested here | Not tested here |
| --- | --- | --- |
| **a. Same Wi-Fi** | The server, its health page on the network address, the mock Canvas login, sync and import, and Expo's manifest and bundle. The app's behaviour has automated tests | A real phone on the network |
| **b. Tunnel** | The mock Canvas and Cue's server behind stand-in tunnels (local proxies at other addresses): login, sync and both imports, with the token never sent to the file store. The tunnel command's address reading, settings, port check and messages have automated tests | **Real Cloudflare tunnels**: `cloudflared` isn't installed here, and downloading it was not allowed in this session. **Expo's `--tunnel`**, which installs `@expo/ngrok` on first use |
| **c. USB cable** | The port list, reading `adb devices`, the messages, and Expo's localhost mode | A real Android phone (none was connected) |

Also not tested here: Windows itself and Node 22 (this computer has Node 24). The scripts use only Node's own modules, and the commands were written for PowerShell.

## What the instructor should try
1. **From a fresh clone**, follow "Quick start for graders" from the top.
2. **Route a first.**
   - If the app says "Cannot reach the Cue server", read the reason it gives.
   - Open the address it shows, with `/health`, in the phone's browser.
   - Use the troubleshooting table.
3. **If the network keeps devices apart** (the health page doesn't load on the phone), try **route b**:
   - `brew install cloudflared` (or `winget install --id Cloudflare.cloudflared`)
   - `npm run tunnel` in `server`
   - `npx expo start --tunnel` in `app`
   - Type the printed `https://….trycloudflare.com` address into the app, then **Log in with Canvas** and import a slide file.
4. **With an Android phone and a cable**, try **route c**.
5. **In Settings → Cue server**, change the address, then **Reset to automatic**.

## Still to do
- **A real tunnel run** (route b) on a phone, before giving the instructions to graders. It needs `cloudflared` installed.
- **A Windows run** of the quick start, if a Windows computer is available.
- **Merge** `grader-setup` into `main`, when you approve.
