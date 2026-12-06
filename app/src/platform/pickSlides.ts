import * as DocumentPicker from 'expo-document-picker';
import type { SlidePick } from '../api/types';

const PDF = 'application/pdf';
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

/** Opens the phone's file picker for one PDF or PowerPoint file; null when the student cancels. */
export async function pickSlides(): Promise<SlidePick | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: [PDF, PPTX], copyToCacheDirectory: true, multiple: false });
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0]!;
  return { uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? PDF, size: asset.size ?? null };
}
