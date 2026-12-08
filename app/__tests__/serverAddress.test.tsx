import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import App from '../App';
import { ApiClient } from '../src/api/client';
import { isExpoTunnel, serverUrl } from '../src/config';
import { ADDRESS_PLACEHOLDER } from '../src/screens/server/ServerAddressForm';
import { CANNOT_REACH } from '../src/screens/server/ServerProblemScreen';
import { BAD_ADDRESS, checkServer, normalizeServerUrl, problemText, SERVER_URL_KEY } from '../src/serverAddress';
import { fakeNotifier } from '../test-support/fakeNotifier';
import { fakeServer, memoryStore } from '../test-support/fakeServer';
import { flush, onScreen, press, tap, texts, type } from '../test-support/ui';

jest.useFakeTimers({ now: new Date(2026, 10, 2, 9, 0), doNotFake: ['nextTick', 'setImmediate'] });

type Node = ReactTestRenderer.ReactTestInstance;

const reply = (status: number, body: unknown) =>
  ({ ok: status < 400, status, json: async () => (body === undefined ? Promise.reject(new SyntaxError('not JSON')) : body) }) as Response;
const never = () => new Promise<Response>(() => {});

describe('working out the address', () => {
  it('uses the computer that serves the app, an environment variable, or localhost', () => {
    expect(serverUrl(undefined, '192.168.1.20:8081')).toBe('http://192.168.1.20:3000');
    expect(serverUrl('https://cue.example.edu/', '192.168.1.20:8081')).toBe('https://cue.example.edu');
    expect(serverUrl(undefined, 'localhost:8081')).toBe('http://localhost:3000');
    expect(serverUrl(undefined, undefined)).toBe('http://localhost:3000');
  });

  it("knows when Expo runs through a tunnel, where that address can't work", () => {
    expect(isExpoTunnel('abc-anonymous-8081.exp.direct')).toBe(true);
    expect(isExpoTunnel('abc.ngrok-free.app:443')).toBe(true);
    expect(isExpoTunnel('192.168.1.20:8081')).toBe(false);
    expect(isExpoTunnel('localhost:8081')).toBe(false);
    expect(isExpoTunnel(undefined)).toBe(false);
  });
});

describe('normalizeServerUrl', () => {
  it.each([
    ['192.168.1.20', 'http://192.168.1.20:3000'],
    ['  192.168.1.20:3000/ ', 'http://192.168.1.20:3000'],
    ['http://192.168.1.20:3000', 'http://192.168.1.20:3000'],
    ['localhost', 'http://localhost:3000'],
    ['HTTPS://Abc-Def.trycloudflare.com/', 'https://abc-def.trycloudflare.com'],
    ['abc-def.trycloudflare.com', 'https://abc-def.trycloudflare.com'],
    ['http://my-laptop.local:3000', 'http://my-laptop.local:3000'],
  ])('%s → %s', (typed, url) => {
    expect(normalizeServerUrl(typed)).toBe(url);
  });

  it.each(['', 'not an address!', 'ftp://192.168.1.20', 'exp://192.168.1.20:8081', 'http://192.168.1.20:99999', 'http://host/api', 'http://user@host', 'http://.host'])(
    'refuses %p',
    (typed) => {
      expect(normalizeServerUrl(typed)).toBeNull();
    },
  );
});

describe('checkServer', () => {
  const at = (respond: () => Promise<Response>) => jest.fn((_url: string, _init?: RequestInit) => respond()) as unknown as typeof fetch;

  it("is happy only with Cue's own /health answer", async () => {
    const fetchImpl = at(async () => reply(200, { ok: true, service: 'cue' }));
    expect(await checkServer('http://192.168.1.20:3000', fetchImpl)).toBeNull();
    expect((fetchImpl as jest.Mock).mock.calls[0][0]).toBe('http://192.168.1.20:3000/health');
  });

  it('says refused or not found when nothing answers', async () => {
    const problem = await checkServer('http://192.168.1.20:3000', at(() => Promise.reject(new TypeError('Network request failed'))));
    expect(problem).toEqual({ kind: 'unreachable' });
    expect(problemText(problem!)).toContain('refused');
  });

  it("says it isn't Cue when something else answers: an error, another service, or a page that isn't JSON", async () => {
    for (const answer of [reply(404, { error: 'nope' }), reply(200, { ok: true }), reply(200, undefined), reply(502, undefined)]) {
      const problem = await checkServer('http://192.168.1.20:3000', at(async () => answer));
      expect(problem).toEqual({ kind: 'not_cue', status: answer.status });
    }
    expect(problemText({ kind: 'not_cue', status: 404 })).toBe("Something answered (HTTP 404), but it isn't the Cue server. Check the port: Cue's server uses 3000.");
  });

  it('gives up after 6 seconds, and cancels the request', async () => {
    let signal: AbortSignal | undefined;
    const fetchImpl = jest.fn((_url: string, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return never();
    }) as unknown as typeof fetch;
    const result = checkServer('http://192.168.1.20:3000', fetchImpl);
    jest.advanceTimersByTime(5999);
    expect(signal?.aborted).toBe(false);
    jest.advanceTimersByTime(1);
    expect(await result).toEqual({ kind: 'timeout' });
    expect(signal?.aborted).toBe(true);
    expect(problemText({ kind: 'timeout' })).toContain('No answer within 6 seconds');
  });
});

describe('choosing the server on the phone', () => {
  const AUTOMATIC = 'http://cue.test';
  const LAPTOP = 'http://192.168.1.20:3000';
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;

  afterEach(async () => {
    await act(async () => tree?.unmount());
    tree = undefined;
  });

  /**
   * The app, with Cue's server answering at the addresses in `cue`, another program at http://other:3000, a
   * tunnel that never answers at https://slow.trycloudflare.com, and nothing anywhere else.
   */
  async function launch({ cue = [LAPTOP], saved }: { cue?: string[]; saved?: string } = {}) {
    const server = fakeServer();
    server.state.connected = true;
    const store = memoryStore();
    if (saved) store.map.set(SERVER_URL_KEY, saved);
    const hosts: string[] = [];
    const fetchImpl = (async (input: string, init?: RequestInit) => {
      const origin = new URL(input).origin;
      hosts.push(origin);
      if (cue.includes(origin)) return server.fetchImpl(input, init);
      if (origin === 'http://other:3000') return reply(404, { error: 'not found' });
      if (origin === 'https://slow.trycloudflare.com') return never();
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    const client = new ApiClient(AUTOMATIC, store, fetchImpl);
    await act(async () => {
      tree = ReactTestRenderer.create(<App client={client} notifier={fakeNotifier('granted').notifier} />);
    });
    await flush();
    return { server, store, hosts, client, root: tree!.root as Node };
  }

  async function testAddress(root: Node, address: string) {
    await type(root, ADDRESS_PLACEHOLDER, address);
    await press(root, 'Test connection');
    await flush();
  }

  async function openSettings(root: Node) {
    await tap(root, 'Settings');
    await flush();
  }

  it('says which address it tried and why it failed, then uses a typed address that works, and keeps it', async () => {
    const { store, hosts, client, root } = await launch();
    expect(texts(root)).toEqual(
      expect.arrayContaining([CANNOT_REACH, `Tried: ${AUTOMATIC}`, problemText({ kind: 'unreachable' }), 'Try again', 'Test connection']),
    );
    expect(hosts).toEqual([AUTOMATIC]); // only the check: nothing else is sent to a server that isn't there

    await testAddress(root, '192.168.1.20');
    expect(texts(root)).not.toContain(CANNOT_REACH);
    expect(texts(root)).toContain(`Cue now uses ${LAPTOP}.`);
    expect(store.map.get(SERVER_URL_KEY)).toBe(LAPTOP);
    expect(client.serverUrl).toBe(LAPTOP);
    expect(hosts.slice(1).every((h) => h === LAPTOP)).toBe(true);
  });

  it('a saved address wins at the next launch', async () => {
    const { hosts, root } = await launch({ saved: LAPTOP });
    expect(texts(root)).not.toContain(CANNOT_REACH);
    expect(hosts.length).toBeGreaterThan(1);
    expect(new Set(hosts)).toEqual(new Set([LAPTOP]));
  });

  it("says why a typed address doesn't work, and saves nothing", async () => {
    const { store, root } = await launch();

    await testAddress(root, 'not an address!');
    expect(texts(root)).toContain(BAD_ADDRESS);

    await testAddress(root, 'http://other:3000');
    expect(texts(root)).toContain(`http://other:3000: ${problemText({ kind: 'not_cue', status: 404 })}`);

    await type(root, ADDRESS_PLACEHOLDER, 'https://slow.trycloudflare.com');
    // Pressed without waiting for it: it waits for the clock, which the test moves on.
    const button = onScreen(root, (n) => typeof n.props.onPress === 'function' && texts(n).includes('Test connection'))[0]!;
    let testing: unknown;
    await act(async () => {
      testing = button.props.onPress();
    });
    await act(async () => {
      jest.advanceTimersByTime(6000);
    });
    await act(async () => {
      await testing;
    });
    await flush();
    expect(texts(root)).toContain(`https://slow.trycloudflare.com: ${problemText({ kind: 'timeout' })}`);

    expect(store.map.has(SERVER_URL_KEY)).toBe(false);
    expect(texts(root)).toContain(CANNOT_REACH);
  });

  it("says so when something that isn't Cue answers at the automatic address", async () => {
    const client = new ApiClient('http://other:3000', memoryStore(), (async () => reply(404, {})) as unknown as typeof fetch);
    await act(async () => {
      tree = ReactTestRenderer.create(<App client={client} notifier={fakeNotifier('granted').notifier} />);
    });
    await flush();
    expect(texts(tree!.root)).toEqual(expect.arrayContaining(['Tried: http://other:3000', problemText({ kind: 'not_cue', status: 404 })]));
  });

  it('Try again uses the same address once the server is there', async () => {
    const cue: string[] = [];
    const { root } = await launch({ cue });
    expect(texts(root)).toContain(CANNOT_REACH);
    cue.push(AUTOMATIC); // the server has started
    await press(root, 'Try again');
    await flush();
    expect(texts(root)).not.toContain(CANNOT_REACH);
  });

  it('Settings shows the address in use, changes it, and resets to automatic', async () => {
    const { store, client, root } = await launch({ cue: [AUTOMATIC, LAPTOP] });
    await openSettings(root);
    expect(texts(root)).toEqual(expect.arrayContaining(['Cue server', AUTOMATIC, 'Automatic: the computer that serves the app']));
    expect(texts(root)).not.toContain('Reset to automatic');

    await testAddress(root, LAPTOP);
    expect(store.map.get(SERVER_URL_KEY)).toBe(LAPTOP);
    expect(client.serverUrl).toBe(LAPTOP);
    await openSettings(root);
    expect(texts(root)).toEqual(expect.arrayContaining([LAPTOP, 'Typed on this phone', 'Reset to automatic']));

    await press(root, 'Reset to automatic');
    await flush();
    expect(store.map.has(SERVER_URL_KEY)).toBe(false);
    expect(client.serverUrl).toBe(AUTOMATIC);
    expect(texts(root)).toContain(`Cue now uses the automatic address, ${AUTOMATIC}.`);
    await openSettings(root);
    expect(texts(root)).toContain('Automatic: the computer that serves the app');
    expect(texts(root)).not.toContain('Reset to automatic');
  });

  it("Settings doesn't change the address when the new one fails", async () => {
    const { store, client, root } = await launch({ cue: [AUTOMATIC] });
    await openSettings(root);
    await testAddress(root, '192.168.1.99');
    expect(texts(root)).toContain(`http://192.168.1.99:3000: ${problemText({ kind: 'unreachable' })}`);
    expect(store.map.has(SERVER_URL_KEY)).toBe(false);
    expect(client.serverUrl).toBe(AUTOMATIC);
  });
});
