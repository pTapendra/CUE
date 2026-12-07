import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useApi } from '../api/ApiContext';
import { ApiError, friendlyMessage } from '../api/client';
import type { Material, Topic } from '../api/types';

/**
 * One topic and its material, loaded each time the screen comes into view, with what can be done to them.
 * `gone` is set when the topic no longer exists (deleted here or elsewhere).
 */
export function useTopic(topicId: string) {
  const api = useApi();
  const [topic, setTopic] = useState<Topic | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [gone, setGone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++latest.current;
    setError(null);
    try {
      const res = await api.getTopic(topicId);
      if (mine !== latest.current) return;
      setTopic(res.topic);
      setMaterials(res.materials);
    } catch (err) {
      if (mine !== latest.current) return;
      if (err instanceof ApiError && err.status === 404) setGone(true);
      else setError(friendlyMessage(err));
    }
  }, [api, topicId]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  /** Runs a change, reports whether it worked, and keeps the message when it did not. */
  const run = useCallback(
    async (action: () => Promise<unknown>): Promise<boolean> => {
      setError(null);
      try {
        await action();
        return true;
      } catch (err) {
        setError(friendlyMessage(err));
        return false;
      }
    },
    [],
  );

  return {
    topic,
    materials,
    gone,
    error,
    reload,
    rename: async (name: string) => {
      const ok = await run(() => api.renameTopic(topicId, name));
      if (ok) await reload();
      return ok;
    },
    deleteTopic: async () => {
      const ok = await run(() => api.deleteTopic(topicId));
      if (ok) setGone(true);
      return ok;
    },
    deleteMaterial: async (id: string) => {
      const ok = await run(() => api.deleteMaterial(id));
      await reload();
      return ok;
    },
  };
}
