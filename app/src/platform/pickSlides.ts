import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import type { SlidePick } from '../api/types';

const PDF = 'application/pdf';
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

/** Opens the phone's file picker for one PDF or PowerPoint file; null when the student cancels. */
export async function pickSlides(): Promise<SlidePick | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [PDF, PPTX],
    // On Android the picker's copy lands in a cache folder Expo Go won't let the app read back, so the
    // file is read through the content:// link the picker returns. iOS needs the copy to read the file.
    copyToCacheDirectory: Platform.OS !== 'android',
    multiple: false,
  });
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0]!;
  return {
    uri: asset.uri,
    name: asset.name,
    mimeType: asset.mimeType ?? PDF,
    size: asset.size ?? null,
    // Read only when the material is saved.
    bytes: async () => new Uint8Array(await new File(asset.uri).arrayBuffer()),
  };
}
