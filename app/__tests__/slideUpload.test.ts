import { convertFormDataAsync } from 'expo/src/winter/fetch/convertFormData';
import { ApiClient } from '../src/api/client';
import type { SlidePick } from '../src/api/types';
import { fakeServer, memoryStore } from '../test-support/fakeServer';

/** The form the client sends for a slide upload, as handed to fetch. */
async function sentForm(slides: SlidePick): Promise<FormData> {
  let body: unknown;
  const server = fakeServer();
  const fetchImpl = ((url: string, init?: RequestInit) => {
    if (url.endsWith('/api/materials')) body = init?.body;
    return server.fetchImpl(url, init);
  }) as typeof fetch;
  const client = new ApiClient('http://cue.test', memoryStore(), fetchImpl);
  await client.saveMaterial(null, { topic: { courseId: 'c', topicName: 'UML' }, note: '', examId: null, slides });
  return body as FormData;
}

// On the phone, FormData is React Native's, patched by Expo; Jest's is Node's, which would hide the problem.
// jest-expo stubs the patch out, so the real one is loaded here.
const { installFormDataPatch } = jest.requireActual<typeof import('expo/src/winter/FormData')>('expo/src/winter/FormData');
const NodeFormData = globalThis.FormData;
beforeAll(() => {
  // React Native has no top-level export of its FormData class.
  // eslint-disable-next-line @react-native/no-deep-imports
  const RnFormData = require('react-native/Libraries/Network/FormData').default;
  installFormDataPatch(RnFormData);
  globalThis.FormData = RnFormData;
});
afterAll(() => {
  globalThis.FormData = NodeFormData;
});

describe('slide uploads through Expo fetch', () => {
  const pick = { uri: 'file:///cache/week3.pdf', name: 'Week 3.pdf', mimeType: 'application/pdf', size: 4 };

  it('encodes the file from its bytes', async () => {
    const form = await sentForm({ ...pick, bytes: async () => new TextEncoder().encode('%PDF') });
    const { body, boundary } = await convertFormDataAsync(form, 'b');
    const text = new TextDecoder().decode(body);
    expect(boundary).toBe('b');
    expect(text).toContain('content-disposition: form-data; name="slides"; filename="Week%203.pdf"\r\ncontent-type: application/pdf\r\n\r\n%PDF\r\n');
  });

  it('cannot encode a file given only by its uri, which is why the bytes reader is needed', async () => {
    const form = await sentForm(pick);
    await expect(convertFormDataAsync(form, 'b')).rejects.toThrow('Unsupported FormDataPart implementation');
  });
});
