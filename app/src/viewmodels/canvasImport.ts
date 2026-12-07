import type { CanvasFile, ImportResult } from '../api/types';

/** Files in one import, as the server allows. */
export const MAX_IMPORT = 5;
export const UP_TO = `Up to ${MAX_IMPORT} files at a time.`;
export const LOOKING = 'Looking in Canvas…';
export const NO_FILES =
  'No PDF or PowerPoint files found for this course in Canvas.';
export const NOT_RESPONDING =
  'Canvas is not responding right now. Try again later.';
export const EACH_OWN = 'Each file is added as its own material.';
export const ALREADY_ADDED = 'Already added';

/** "1.2 MB" or "300 KB". */
export function fileSize(bytes: number): string {
  if (bytes >= 1024 * 1024)
    return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** The line under a file's name: its size and where it is in Canvas. */
export function fileDetails(f: CanvasFile): string {
  return `${fileSize(f.size)} · ${f.foundIn}`;
}

/** "Adding 3 files…" while an import runs. */
export function addingLabel(count: number): string {
  return count === 1 ? 'Adding 1 file…' : `Adding ${count} files…`;
}

/**
 * What to tell the student after an import where some file couldn't be added: how many were and weren't,
 * then each refused file's name and reason.
 */
export function importProblems(
  results: ImportResult[],
  names: Map<string, string>,
): string {
  const failed = results.filter(r => r.error);
  const added = results.length - failed.length;
  const reasons = failed.map(
    r => `${names.get(r.canvasFileId) ?? 'A file'}: ${r.error!.message}`,
  );
  if (results.length === 1) return failed[0]!.error!.message;
  const head =
    added === 0
      ? `${
          failed.length === 1
            ? "1 file couldn't"
            : `${failed.length} files couldn't`
        } be added.`
      : `${added} added. ${failed.length} couldn't be added.`;
  return [head, ...reasons].join('\n');
}

/** Toggles a file in the selection: at most `max`, and a single choice replaces the last when `max` is 1. */
export function toggleFile(
  selected: string[],
  id: string,
  max: number,
): string[] {
  if (selected.includes(id)) return selected.filter(x => x !== id);
  if (max === 1) return [id];
  return selected.length >= max ? selected : [...selected, id];
}
