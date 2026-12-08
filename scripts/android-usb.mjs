#!/usr/bin/env node
// For an Android phone on a USB cable, when Wi-Fi can't be used: makes the
// phone's localhost ports reach this computer (adb reverse), so Expo, Cue's
// server and the mock Canvas need no network at all. Run it from the server
// folder, with the phone plugged in and USB debugging on:
//
//   npm run usb                        # Metro on 8081
//   npm run usb -- --metro-port 8082   # if Expo runs on another port
//
// Then start the app with  npx expo start --localhost  (it then looks for
// Cue's server at http://localhost:3000, which this forwards). Run it again
// after unplugging the phone: the forwarding ends with the connection.
//
// Needs adb, from Android's platform tools:
//   macOS:    brew install --cask android-platform-tools
//   Windows:  winget install --id Google.PlatformTools   (then open a new terminal)
//
// Settings (environment variables):
//   ADB   the adb program, when it isn't on the PATH

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The ports to forward: Metro (the app itself), Cue's server, the mock Canvas and its file store. */
export function usbPorts(metroPort = 8081) {
  return [
    { port: metroPort, what: "Expo (Metro)" },
    { port: 3000, what: "Cue's server" },
    { port: 4000, what: "the mock Canvas" },
    { port: 4001, what: "the mock Canvas's file store" },
  ];
}

/** The devices `adb devices` lists as ready, and those that need a tap on the phone first. */
export function devicesIn(output) {
  const rows = output
    .split("\n")
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter((cols) => cols.length >= 2);
  return {
    ready: rows.filter(([, state]) => state === "device").map(([id]) => id),
    unauthorized: rows.filter(([, state]) => state === "unauthorized").map(([id]) => id),
  };
}

function metroPortOf(argv) {
  const i = argv.indexOf("--metro-port");
  const port = i >= 0 ? Number(argv[i + 1]) : 8081;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("--metro-port needs a port number, such as 8082.");
    process.exit(1);
  }
  return port;
}

function main() {
  const adb = process.env.ADB || "adb";
  const run = (args) => spawnSync(adb, args, { encoding: "utf8" });

  const list = run(["devices"]);
  if (list.error) {
    console.error(
      [
        "adb is not installed (or not on the PATH). It comes with Android's platform tools:",
        "  macOS:    brew install --cask android-platform-tools",
        "  Windows:  winget install --id Google.PlatformTools   (then open a new terminal)",
        "Or set ADB to where it is.",
      ].join("\n"),
    );
    process.exit(1);
  }
  const { ready, unauthorized } = devicesIn(list.stdout);
  if (ready.length === 0) {
    console.error(
      unauthorized.length > 0
        ? "The phone is connected but hasn't allowed this computer yet: unlock it and tap Allow on \"Allow USB debugging?\", then run this again."
        : "No phone found. Plug it in with a data cable, turn on Developer options > USB debugging, and run this again.",
    );
    process.exit(1);
  }
  if (ready.length > 1) {
    console.error(`More than one device is connected (${ready.join(", ")}). Unplug the others (or close emulators) and run this again.`);
    process.exit(1);
  }

  const metroPort = metroPortOf(process.argv);
  for (const { port, what } of usbPorts(metroPort)) {
    const result = run(["reverse", `tcp:${port}`, `tcp:${port}`]);
    if (result.status !== 0) {
      console.error(`adb reverse for ${what} (port ${port}) failed: ${(result.stderr || result.stdout).trim()}`);
      process.exit(1);
    }
    console.log(`Phone localhost:${port} -> this computer's port ${port} (${what})`);
  }

  console.log(`
Done. Now:
  1. Start Cue's server (npm run dev). For Log in with Canvas through the mock,
     put these in server/.env first (and restart the server):
       CUE_CANVAS_URL=http://localhost:4000
       CUE_CANVAS_CLIENT_ID=cue-mock
       CUE_CANVAS_CLIENT_SECRET=cue-mock-secret
       CUE_ALLOW_INSECURE_CANVAS=1
     and run npm run mock-canvas in another terminal.
  2. In the app folder:  npx expo start --localhost${metroPort === 8081 ? "" : ` --port ${metroPort}`}
     then press a to open it in Expo Go on the phone.`);
}

/** Whether this file was run with node (not imported by a test). Windows paths may differ in case. */
function runDirectly() {
  if (!process.argv[1]) return false;
  const same = (a, b) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);
  return same(resolve(process.argv[1]), fileURLToPath(import.meta.url));
}

if (runDirectly()) main();
