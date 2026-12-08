#!/usr/bin/env node
// Runs Cue's server and the mock Canvas behind https tunnels, for phones on a
// network that keeps devices from reaching each other (campus or guest Wi-Fi,
// a VPN). Run it from the server folder, instead of npm run dev:
//
//   npm run tunnel                 # Cue's server and the mock Canvas
//   npm run tunnel -- --no-canvas  # Cue's server only; Canvas settings from server/.env
//
// It uses Cloudflare quick tunnels (https://<random>.trycloudflare.com), which
// need no account, only the cloudflared program:
//
//   macOS:    brew install cloudflared
//   Windows:  winget install --id Cloudflare.cloudflared   (then open a new terminal)
//
// It starts Cue's server (port 3000) and, unless --no-canvas, the mock Canvas
// (4000, and its file store on 4001), each with a tunnel, and tells them their
// tunnel addresses. server/.env is read as usual but never changed. When every
// tunnel answers, it prints the address to type into the app. Ctrl+C stops it all.
//
// Settings (environment variables):
//   CLOUDFLARED   the cloudflared program, when it isn't on the PATH

import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SERVER_DIR = join(ROOT, "server");
const CUE_PORT = 3000;
const CANVAS_PORT = 4000;
const STORE_PORT = CANVAS_PORT + 1;
const MOCK_CLIENT_ID = "cue-mock";
const MOCK_CLIENT_SECRET = "cue-mock-secret";
/** How long a tunnel may take to come up and answer (new names can take a while to resolve). */
const READY_SECONDS = 90;

/** The quick tunnel's address in cloudflared's output (not its own API's). */
export function tunnelUrlIn(text) {
  return /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/i.exec(text)?.[0] ?? null;
}

/** The environment Cue's server is started with: Canvas login through the mock's tunnel, unless `canvasUrl` is null. */
export function serverEnv(base, canvasUrl) {
  const env = { ...base, PORT: String(CUE_PORT) };
  if (canvasUrl) {
    env.CUE_CANVAS_URL = canvasUrl;
    env.CUE_CANVAS_CLIENT_ID = MOCK_CLIENT_ID;
    env.CUE_CANVAS_CLIENT_SECRET = MOCK_CLIENT_SECRET;
  }
  return env;
}

/** The environment the mock Canvas is started with, so the links it gives out are the tunnels'. */
export function mockEnv(base, canvasUrl, storeUrl) {
  return {
    ...base,
    MOCK_CANVAS_PORT: String(CANVAS_PORT),
    MOCK_CANVAS_CLIENT_ID: MOCK_CLIENT_ID,
    MOCK_CANVAS_CLIENT_SECRET: MOCK_CLIENT_SECRET,
    MOCK_CANVAS_URL: canvasUrl,
    MOCK_CANVAS_STORE_URL: storeUrl,
  };
}

const children = [];

function stopAll(code = 0) {
  for (const child of children) if (child.exitCode === null) child.kill();
  process.exit(code);
}

function fail(message) {
  console.error(`\n${message}`);
  stopAll(1);
}

function cloudflared() {
  const command = process.env.CLOUDFLARED || "cloudflared";
  const probe = spawnSync(command, ["--version"], { encoding: "utf8" });
  if (probe.error || probe.status !== 0) {
    fail(
      [
        "cloudflared is not installed (or not on the PATH). It makes the tunnels, and needs no account:",
        "  macOS:    brew install cloudflared",
        "  Windows:  winget install --id Cloudflare.cloudflared   (then open a new terminal)",
        "  Other:    https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/",
        "Or set CLOUDFLARED to where it is.",
      ].join("\n"),
    );
  }
  return command;
}

function portFree(port) {
  return new Promise((resolve) => {
    const probe = createServer()
      .once("error", () => resolve(false))
      .once("listening", () => probe.close(() => resolve(true)))
      .listen(port);
  });
}

/** Prefixes each line a child prints, so the window shows who said what. */
function relay(child, label) {
  for (const stream of [child.stdout, child.stderr]) {
    let rest = "";
    stream.setEncoding("utf8");
    stream.on("data", (chunk) => {
      const lines = (rest + chunk).split("\n");
      rest = lines.pop();
      for (const line of lines) console.log(`[${label}] ${line}`);
    });
  }
}

function start(label, command, args, options, { quiet = false } = {}) {
  const child = spawn(command, args, { ...options, stdio: ["ignore", "pipe", "pipe"] });
  children.push(child);
  if (!quiet) relay(child, label);
  child.on("exit", (code) => {
    if (!stopping) fail(`${label} stopped (exit code ${code}). See its lines above.`);
  });
  return child;
}

/** Starts a quick tunnel to `port` and resolves with its address. */
function tunnel(command, port, label) {
  return new Promise((resolve, reject) => {
    const child = start(label, command, ["tunnel", "--no-autoupdate", "--url", `http://localhost:${port}`], {}, { quiet: true });
    let seen = "";
    const timer = setTimeout(() => reject(new Error(`No ${label} address from cloudflared after ${READY_SECONDS} s:\n${seen.slice(-2000)}`)), READY_SECONDS * 1000);
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding("utf8");
      stream.on("data", (chunk) => {
        seen += chunk;
        const url = tunnelUrlIn(seen);
        if (url) {
          clearTimeout(timer);
          resolve(url);
        }
      });
    }
  });
}

/** Waits until `url` answers in a way `ok` accepts (a new tunnel name can take a few seconds to resolve). */
async function answers(url, ok) {
  const until = Date.now() + READY_SECONDS * 1000;
  while (Date.now() < until) {
    try {
      const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5000) });
      if (await ok(res)) return true;
    } catch {
      // not yet
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return false;
}

let stopping = false;

async function main() {
  const canvas = !process.argv.includes("--no-canvas");
  const command = cloudflared();
  process.on("SIGINT", () => {
    stopping = true;
    console.log("\nStopping the tunnels, the mock Canvas and Cue's server.");
    stopAll(0);
  });
  process.on("SIGTERM", () => {
    stopping = true;
    stopAll(0);
  });

  for (const [port, who] of [[CUE_PORT, "Cue's server"], ...(canvas ? [[CANVAS_PORT, "the mock Canvas"], [STORE_PORT, "the mock Canvas's file store"]] : [])]) {
    if (!(await portFree(port))) {
      fail(`Port ${port} is in use. This command starts ${who} itself: stop the one already running (Ctrl+C in its window), or whatever else uses the port, and run it again.`);
    }
  }

  console.log("Starting the tunnels (this takes a few seconds)...");
  const [cueUrl, canvasUrl, storeUrl] = await Promise.all([
    tunnel(command, CUE_PORT, "tunnel 3000"),
    canvas ? tunnel(command, CANVAS_PORT, "tunnel 4000") : null,
    canvas ? tunnel(command, STORE_PORT, "tunnel 4001") : null,
  ]).catch((err) => fail(err.message));

  if (canvas) start("canvas", process.execPath, [join(ROOT, "scripts", "mock-canvas.mjs")], { env: mockEnv(process.env, canvasUrl, storeUrl) });
  const tsx = createRequire(join(SERVER_DIR, "package.json")).resolve("tsx/cli");
  start("server", process.execPath, [tsx, "src/index.ts"], { cwd: SERVER_DIR, env: serverEnv(process.env, canvasUrl) });

  console.log("Waiting until the tunnels answer...");
  const checks = [
    answers(`${cueUrl}/health`, async (res) => res.ok && (await res.json()).service === "cue").then((ok) => ok || `Cue's server did not answer at ${cueUrl}/health`),
  ];
  if (canvas) {
    checks.push(answers(`${canvasUrl}/`, async (res) => res.ok).then((ok) => ok || `The mock Canvas did not answer at ${canvasUrl}`));
    checks.push(answers(`${storeUrl}/blob/0/x`, async (res) => res.status === 403).then((ok) => ok || `The file store did not answer at ${storeUrl}`));
  }
  const problems = (await Promise.all(checks)).filter((r) => r !== true);
  if (problems.length > 0) fail(`${problems.join("\n")}.\nThe network may block Cloudflare's tunnels: try another network, or the USB cable (README).`);

  const line = "=".repeat(72);
  console.log(`\n${line}`);
  console.log(`Cue server:   ${cueUrl}`);
  console.log("  Type this into the app: on \"Cannot reach the Cue server\" under Server address,");
  console.log("  or in Settings > Cue server. Then tap Test connection.");
  if (canvas) {
    console.log(`Mock Canvas:  ${canvasUrl}`);
    console.log("  Log in with Canvas opens it on the phone; tap a demo student.");
  }
  console.log("\nStart the app in another terminal:  cd app  then  npx expo start --tunnel");
  console.log("These addresses change each time this runs. Ctrl+C stops everything.");
  console.log(`${line}\n`);
}

/** Whether this file was run with node (not imported by a test). Windows paths may differ in case. */
function runDirectly() {
  if (!process.argv[1]) return false;
  const same = (a, b) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);
  return same(resolve(process.argv[1]), fileURLToPath(import.meta.url));
}

if (runDirectly()) main();
