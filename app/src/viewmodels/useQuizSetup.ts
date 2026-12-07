import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApi } from '../api/ApiContext';
import { friendlyMessage } from '../api/client';
import type { Material, QuizScope, QuizStarted } from '../api/types';
import { COUNT_DEFAULT, clampCount, groupByTopic, preselected, selectable } from './quiz';

/**
 * Choosing what a quiz uses: the course's material (only the exam's for an exam quiz), preselected by
 * where the quiz was started, and how many questions. `start` asks the server; a failure keeps the choice.
 */
export function useQuizSetup(scope: QuizScope) {
  const api = useApi();
  const [materials, setMaterials] = useState<Material[] | null>(null);
  const [topicNames, setTopicNames] = useState(new Map<string, string>());
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [count, setCount] = useState(COUNT_DEFAULT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scopeRef = useRef(scope);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [{ materials: all }, { topics }] = await Promise.all([
        api.courseMaterial(scopeRef.current.courseId),
        api.listTopics(scopeRef.current.courseId),
      ]);
      const choices = selectable(all, scopeRef.current);
      setMaterials(choices);
      setTopicNames(new Map(topics.map((t) => [t.id, t.name])));
      setChosen(new Set(preselected(choices, scopeRef.current)));
    } catch (err) {
      setError(friendlyMessage(err));
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const groups = useMemo(() => groupByTopic(materials ?? [], topicNames), [materials, topicNames]);

  async function start(): Promise<QuizStarted | null> {
    if (busy || chosen.size === 0) return null;
    setBusy(true);
    setError(null);
    try {
      const ids = (materials ?? []).filter((m) => chosen.has(m.id)).map((m) => m.id);
      return await api.startQuiz({
        courseId: scope.courseId,
        examId: scope.kind === 'exam' ? scope.examId : null,
        materialIds: ids,
        count,
      });
    } catch (err) {
      setError(friendlyMessage(err));
      return null;
    } finally {
      setBusy(false);
    }
  }

  return {
    materials,
    groups,
    chosen,
    count,
    busy,
    error,
    loaded: materials !== null,
    reload: load,
    toggle: (id: string) =>
      setChosen((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    setCount: (n: number) => setCount(clampCount(n)),
    start,
  };
}
