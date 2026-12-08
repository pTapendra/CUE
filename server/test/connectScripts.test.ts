import { spawn, type ChildProcess } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error: a plain JavaScript script, run with node
import { devicesIn, usbPorts } from "../../scripts/android-usb.mjs";
// @ts-expect-error: a plain JavaScript script, run with node
import { mockEnv, serverEnv, tunnelUrlIn } from "../../scripts/tunnel.mjs";

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "scripts");

describe("npm run tunnel", () => {
  it("finds the quick tunnel's address in cloudflared's output, not its API's", () => {
    const output = [
      "2026-12-08T10:00:00Z INF Requesting new quick Tunnel on trycloudflare.com...",
      "2026-12-08T10:00:01Z ERR failed to reach https://api.trycloudflare.com/tunnel, retrying",
      "2026-12-08T10:00:02Z INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |",
      "2026-12-08T10:00:02Z INF |  https://plain-words-here-1234.trycloudflare.com                                          |",
    ].join("\n");
    expect(tunnelUrlIn(output)).toBe("https://plain-words-here-1234.trycloudflare.com");
    expect(tunnelUrlIn(output.split("\n").slice(0, 2).join("\n"))).toBeNull();
  });

  it("starts Cue's server with Canvas login through the mock's tunnel, or leaves server/.env's Canvas settings alone", () => {
    const withCanvas = serverEnv({ KEEP: "1" }, "https://canvas-x.trycloudflare.com");
    expect(withCanvas).toMatchObject({
      KEEP: "1",
      PORT: "3000",
      CUE_CANVAS_URL: "https://canvas-x.trycloudflare.com",
      CUE_CANVAS_CLIENT_ID: "cue-mock",
      CUE_CANVAS_CLIENT_SECRET: "cue-mock-secret",
    });
    expect(withCanvas.CUE_ALLOW_INSECURE_CANVAS).toBeUndefined(); // https: not needed
    expect(serverEnv({}, null)).toEqual({ PORT: "3000" });
  });

  it("tells the mock its own tunnel addresses", () => {
    expect(mockEnv({}, "https://c.trycloudflare.com", "https://s.trycloudflare.com")).toMatchObject({
      MOCK_CANVAS_PORT: "4000",
      MOCK_CANVAS_URL: "https://c.trycloudflare.com",
      MOCK_CANVAS_STORE_URL: "https://s.trycloudflare.com",
    });
  });
});

describe("npm run usb", () => {
  it("forwards Metro, Cue's server, the mock Canvas and its file store", () => {
    expect(usbPorts().map((p: { port: number }) => p.port)).toEqual([8081, 3000, 4000, 4001]);
    expect(usbPorts(8082)[0].port).toBe(8082);
  });

  it("reads adb devices, telling a phone that hasn't allowed the computer apart", () => {
    const output = "List of devices attached\nR58M123ABC\tdevice\nemulator-5554\tunauthorized\n\n";
    expect(devicesIn(output)).toEqual({ ready: ["R58M123ABC"], unauthorized: ["emulator-5554"] });
    expect(devicesIn("List of devices attached\n\n")).toEqual({ ready: [], unauthorized: [] });
  });
});

describe("the mock Canvas behind a tunnel", () => {
  let mock: ChildProcess | undefined;
  afterEach(() => {
    mock?.kill();
    mock = undefined;
  });

  async function startMock(env: Record<string, string>) {
    const port = 41000 + Math.floor(Math.random() * 4000) * 2;
    mock = spawn(process.execPath, [join(SCRIPTS, "mock-canvas.mjs")], {
      env: { ...process.env, MOCK_CANVAS_PORT: String(port), ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let printed = "";
    await new Promise<void>((resolve, reject) => {
      mock!.stdout!.on("data", (d) => {
        printed += d;
        if (printed.includes("To connect with a token")) resolve();
      });
      mock!.on("exit", (code) => reject(new Error(`mock exited ${code}`)));
    });
    return { base: `http://localhost:${port}`, printed };
  }

  const get = (url: string) => fetch(url, { headers: { Authorization: "Bearer maya-demo-token" }, redirect: "manual" });

  it("gives out its tunnel's addresses: file links, next pages and download redirects to the store's tunnel", async () => {
    const { base, printed } = await startMock({
      MOCK_CANVAS_URL: "https://canvas-x.trycloudflare.com/",
      MOCK_CANVAS_STORE_URL: "https://store-x.trycloudflare.com",
    });
    expect(printed).toContain("CUE_CANVAS_URL=https://canvas-x.trycloudflare.com");
    expect(printed).not.toContain("CUE_ALLOW_INSECURE_CANVAS");

    const files = (await (await get(`${base}/api/v1/courses/101/files`)).json()) as { url: string }[];
    const link = files.find((f) => f.url)!.url;
    expect(link).toMatch(/^https:\/\/canvas-x\.trycloudflare\.com\/files\/\d+\/download\?/);

    const download = await get(base + new URL(link).pathname + new URL(link).search);
    expect(download.status).toBe(302);
    expect(download.headers.get("location")).toMatch(/^https:\/\/store-x\.trycloudflare\.com\/blob\//);

    const page = await get(`${base}/api/v1/courses/101/assignments?per_page=1`);
    expect(page.headers.get("link")).toMatch(/^<https:\/\/canvas-x\.trycloudflare\.com\/api\/v1\/courses\/101\/assignments\?/);
  });

  it("without them, uses the address it was reached at, as before", async () => {
    const { base, printed } = await startMock({});
    expect(printed).toContain("CUE_ALLOW_INSECURE_CANVAS=1");
    const files = (await (await get(`${base}/api/v1/courses/101/files`)).json()) as { url: string }[];
    expect(files.find((f) => f.url)!.url.startsWith(`${base}/files/`)).toBe(true);
    const link = new URL(files.find((f) => f.url)!.url);
    const download = await get(`${base}${link.pathname}${link.search}`);
    expect(download.headers.get("location")).toMatch(new RegExp(`^http://localhost:${Number(new URL(base).port) + 1}/blob/`));
  });
});
