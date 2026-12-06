import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useApi } from '../api/ApiContext';
import { friendlyMessage } from '../api/client';
import type { TopicSummary } from '../api/types';

/** A course's topics, loaded each time the screen comes into view. A failed load keeps the last list. */
export function useTopics(courseId: string) {
  const api = useApi();
  const [topics, setTopics] = useState<TopicSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++latest.current;
    setError(null);
    try {
      const res = await api.listTopics(courseId);
      if (mine === latest.current) setTopics(res.topics);
    } catch (err) {
      if (mine === latest.current) setError(friendlyMessage(err));
    }
  }, [api, courseId]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  return { topics, error, reload };
}
