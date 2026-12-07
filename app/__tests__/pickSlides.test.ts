import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';
import { pickSlides } from '../src/platform/pickSlides';

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-file-system', () => ({
  File: jest.fn((uri: string) => ({ arrayBuffer: async () => new TextEncoder().encode(`bytes of ${uri}`).buffer })),
}));

const getDocument = DocumentPicker.getDocumentAsync as jest.Mock;
const asset = { uri: 'content://downloads/7', name: 'Week 3.pdf', mimeType: 'application/pdf', size: 9 };

describe('pickSlides', () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
    getDocument.mockReset();
  });

  it("on Android reads the picked file itself, since Expo Go can't read the picker's cached copy", async () => {
    Platform.OS = 'android';
    getDocument.mockResolvedValue({ canceled: false, assets: [asset] });
    const pick = await pickSlides();
    expect(getDocument.mock.calls[0]![0]).toMatchObject({ copyToCacheDirectory: false, multiple: false });
    expect(pick).toMatchObject({ uri: asset.uri, name: 'Week 3.pdf', mimeType: 'application/pdf', size: 9 });
    expect(new TextDecoder().decode(await pick!.bytes!())).toBe('bytes of content://downloads/7');
  });

  it('on iOS reads the copy', async () => {
    Platform.OS = 'ios';
    getDocument.mockResolvedValue({ canceled: false, assets: [{ ...asset, uri: 'file:///tmp/Week 3.pdf' }] });
    await pickSlides();
    expect(getDocument.mock.calls[0]![0]).toMatchObject({ copyToCacheDirectory: true });
  });

  it('returns null when the student cancels', async () => {
    getDocument.mockResolvedValue({ canceled: true, assets: null });
    expect(await pickSlides()).toBeNull();
  });
});
