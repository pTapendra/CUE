import { useCallback, useEffect, useState } from 'react';
import { useApi } from '../api/ApiContext';
import { ApiError, friendlyMessage } from '../api/client';
import type { CanvasFile } from '../api/types';
import { NOT_RESPONDING, toggleFile } from './canvasImport';

/** What the student can do about a failed listing: connect Canvas again in Settings, or try again. */
export type ListProblem = { message: string; action: 'settings' | 'retry' };

/** The course's files in Canvas, for picking up to `max` to import. */
export function useCanvasFiles(
  courseId: string,
  topicId: string | null,
  max: number,
) {
  const api = useApi();
  const [files, setFiles] = useState<CanvasFile[] | null>(null);
  const [problem, setProblem] = useState<ListProblem | null>(null);
  const [selected, setSelected] = useState<string[]>([]);

  const load = useCallback(async () => {
    setProblem(null);
    setFiles(null);
    try {
      setFiles((await api.canvasFiles(courseId, topicId)).files);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : null;
      if (code === 'canvas_token_rejected' || code === 'canvas_not_connected')
        setProblem({ message: friendlyMessage(err), action: 'settings' });
      else if (code === 'canvas_unavailable')
        setProblem({ message: NOT_RESPONDING, action: 'retry' });
      else setProblem({ message: friendlyMessage(err), action: 'retry' });
      setFiles([]);
    }
  }, [api, courseId, topicId]);

  useEffect(() => {
    load();
  }, [load]);

  return {
    loading: files === null,
    files: files ?? [],
    problem,
    retry: load,
    selected,
    /** Picks or unpicks a file; one the topic already has can't be picked. */
    toggle: (id: string) => {
      if (files?.find(f => f.id === id)?.alreadyAdded) return;
      setSelected(s => toggleFile(s, id, max));
    },
  };
}
