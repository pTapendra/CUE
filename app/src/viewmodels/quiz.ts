import type { FlagReason, Material, QuizResult, QuizScope } from '../api/types';
import { notePreview } from './topics';

/** The reasons a student can give for flagging a question, in the order shown. */
export const FLAG_REASONS: { value: FlagReason; label: string }[] = [
  { value: 'wrong_answer', label: 'Wrong answer' },
  { value: 'not_in_material', label: 'Not in my material' },
  { value: 'unclear', label: 'Unclear' },
  { value: 'other', label: 'Other' },
];

export const COUNT_MIN = 3;
export const COUNT_MAX = 10;
export const COUNT_DEFAULT = 5;

export const MAKING = 'Making your quiz…';
export const OFFLINE_NOTE = 'Practice questions made without the question service.';
export const TRIMMED_NOTE = 'Cue used part of your material because it was long.';
export const NO_MATERIAL = 'No material to quiz on.';

/** The material the student may choose: for an exam, only what is attached to it (N1). */
export function selectable(materials: Material[], scope: QuizScope): Material[] {
  return scope.kind === 'exam' ? materials.filter((m) => m.examId === scope.examId) : materials;
}

/** What is ticked when the setup opens: the topic's material, the whole course's, or the exam's. */
export function preselected(materials: Material[], scope: QuizScope): string[] {
  const choices = selectable(materials, scope);
  return (scope.kind === 'topic' ? choices.filter((m) => m.topicId === scope.topicId) : choices).map((m) => m.id);
}

export interface TopicGroup {
  topicId: string;
  name: string;
  materials: Material[];
}

/** Material grouped under its topic, topics by name. */
export function groupByTopic(materials: Material[], topicNames: Map<string, string>): TopicGroup[] {
  const groups = new Map<string, TopicGroup>();
  for (const m of materials) {
    const g = groups.get(m.topicId) ?? { topicId: m.topicId, name: topicNames.get(m.topicId) ?? 'Topic', materials: [] };
    g.materials.push(m);
    groups.set(m.topicId, g);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** How a piece of material is named in the list: its slide file, or the start of its note. */
export function materialLabel(m: Material): string {
  return m.slideName ?? (m.note ? notePreview(m.note, 60) : 'Material');
}

export const clampCount = (n: number) => Math.min(COUNT_MAX, Math.max(COUNT_MIN, n));

export const progressLabel = (position: number, total: number) => `Question ${position} of ${total}`;

export const scoreLabel = (right: number, answered: number) => `${right} of ${answered} right`;

/** The end of a quiz: the score, and each topic weakest first (the server orders them). */
export function resultLines(result: QuizResult): { score: string; topics: { name: string; line: string }[] } {
  return {
    score: result.answered === 0 ? 'No answers counted.' : scoreLabel(result.right, result.answered),
    topics: result.topics.map((t) => ({ name: t.name, line: scoreLabel(t.right, t.answered) })),
  };
}
