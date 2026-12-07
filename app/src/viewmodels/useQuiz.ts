import { useState } from 'react';
import { useApi } from '../api/ApiContext';
import { friendlyMessage } from '../api/client';
import type { AnswerMarked, FlagReason, QuizResult, QuizStarted } from '../api/types';

/**
 * Taking a quiz, one question at a time: answer it (the server marks it), see the feedback, flag it if it's
 * bad (with a reason, if the student gives one), go to the next. After the last question, the result.
 */
export function useQuiz(quiz: QuizStarted) {
  const api = useApi();
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<number | null>(null);
  const [marked, setMarked] = useState<AnswerMarked | null>(null);
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  /** The reasons are shown: the student pressed Flag this question. */
  const [choosingReason, setChoosingReason] = useState(false);
  const [result, setResult] = useState<QuizResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const question = quiz.questions[index] ?? null;
  const last = index === quiz.questions.length - 1;

  async function attempt<T>(action: () => Promise<T>): Promise<T | null> {
    setBusy(true);
    setError(null);
    try {
      return await action();
    } catch (err) {
      setError(friendlyMessage(err));
      return null;
    } finally {
      setBusy(false);
    }
  }

  return {
    question,
    index,
    total: quiz.questions.length,
    chosen,
    marked,
    flagged: question ? flagged.has(question.id) : false,
    result,
    busy,
    error,
    last,
    answer: async (choice: number) => {
      if (!question || marked || busy) return;
      setChosen(choice);
      const res = await attempt(() => api.answerQuestion(quiz.id, question.id, choice));
      if (res) setMarked(res);
      else setChosen(null);
    },
    choosingReason,
    startFlag: () => setChoosingReason(true),
    cancelFlag: () => setChoosingReason(false),
    flag: async (reason: FlagReason | null) => {
      if (!question || flagged.has(question.id)) return;
      const ok = await attempt(async () => {
        await api.flagQuestion(quiz.id, question.id, reason);
        return true;
      });
      if (ok) {
        setFlagged((prev) => new Set(prev).add(question.id));
        setChoosingReason(false);
      }
    },
    next: async () => {
      if (!last) {
        setIndex(index + 1);
        setChosen(null);
        setMarked(null);
        setError(null);
        setChoosingReason(false);
        return;
      }
      const res = await attempt(() => api.quizResult(quiz.id));
      if (res) setResult(res);
    },
  };
}
