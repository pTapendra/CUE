import type { TokenStore } from './api/client';

/** Where the phone keeps an address typed by the student, which wins over the automatic one. */
export const SERVER_URL_KEY = 'cue.serverUrl';

/** How long the app waits for the server to answer /health. */
export const CHECK_TIMEOUT_MS = 6000;

/** Why the server couldn't be used. */
export type ServerProblem =
  | { kind: 'timeout' }
  /** Refused, or the name couldn't be found: the phone can't tell these apart. */
  | { kind: 'unreachable' }
  /** Something answered, but not Cue's server (another program on the port, a tunnel's error page, ...). */
  | { kind: 'not_cue'; status: number };

/**
 * Cleans up an address the student typed. Only http and https are allowed, and a trailing slash goes. Without a
 * scheme, a computer's address means Cue's port on it (`192.168.1.20` → `http://192.168.1.20:3000`), and a name
 * means a tunnel (`abc.trycloudflare.com` → `https://abc.trycloudflare.com`). Null when Cue can't use it.
 */
export function normalizeServerUrl(text: string): string | null {
  const typed = text.trim();
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed);
  const m = /^(?:(https?):\/\/)?([a-z0-9.-]+)(?::(\d{1,5}))?\/*$/i.exec(typed);
  if (!m || (hasScheme && !m[1])) return null;
  const host = m[2]!.toLowerCase();
  if (host.startsWith('.') || host.endsWith('.') || host.includes('..')) return null;
  const computer = host === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  const scheme = (m[1] ?? (computer ? 'http' : 'https')).toLowerCase();
  const port = m[3] ?? (!hasScheme && computer ? '3000' : null);
  if (port !== null && (Number(port) < 1 || Number(port) > 65535)) return null;
  return `${scheme}://${host}${port ? `:${port}` : ''}`;
}

/** Asks `url`/health whether Cue's server is there. Null means it is. */
export async function checkServer(url: string, fetchImpl: typeof fetch, timeoutMs = CHECK_TIMEOUT_MS): Promise<ServerProblem | null> {
  const controller = typeof AbortController === 'undefined' ? null : new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<ServerProblem>((resolve) => {
    timer = setTimeout(() => {
      controller?.abort();
      resolve({ kind: 'timeout' });
    }, timeoutMs);
  });
  const ask = async (): Promise<ServerProblem | null> => {
    let res: Response;
    try {
      res = await fetchImpl(`${url}/health`, { headers: { Accept: 'application/json' }, signal: controller?.signal });
    } catch {
      return { kind: 'unreachable' };
    }
    const body = (await res.json().catch(() => null)) as { ok?: unknown; service?: unknown } | null;
    return res.ok && body?.ok === true && body.service === 'cue' ? null : { kind: 'not_cue', status: res.status };
  };
  try {
    return await Promise.race([ask(), timedOut]);
  } finally {
    clearTimeout(timer);
  }
}

/** What went wrong, and what to try, in words for the person holding the phone. */
export function problemText(problem: ServerProblem): string {
  switch (problem.kind) {
    case 'timeout':
      return `No answer within ${CHECK_TIMEOUT_MS / 1000} seconds. The phone can't reach this computer: check both are on the same Wi-Fi, not a guest or campus network that keeps devices apart, and that the computer's firewall lets Node in. Or use a tunnel address.`;
    case 'unreachable':
      return 'The connection was refused, or the address could not be found. Check the Cue server is running (npm run dev in the server folder) and the address and port are right.';
    case 'not_cue':
      return `Something answered (HTTP ${problem.status}), but it isn't the Cue server. Check the port: Cue's server uses 3000.`;
  }
}

/** Shown when Expo runs through a tunnel: the automatic address can't work then. */
export const TUNNEL_HINT = "Expo is running through a tunnel, so Cue can't work out the server's address by itself. Type the https address that npm run tunnel printed for the Cue server.";

export const BAD_ADDRESS = 'Type an address like http://192.168.1.20:3000 or https://name.trycloudflare.com';

export async function loadServerOverride(store: TokenStore): Promise<string | null> {
  try {
    const saved = await store.getItem(SERVER_URL_KEY);
    return saved ? normalizeServerUrl(saved) : null;
  } catch {
    return null;
  }
}

export function saveServerOverride(store: TokenStore, url: string | null): Promise<void> {
  return url === null ? store.removeItem(SERVER_URL_KEY) : store.setItem(SERVER_URL_KEY, url);
}
