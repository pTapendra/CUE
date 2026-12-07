/** Marking by question type (Strategy): the Quiz Runner never compares answers itself. */

export type QuestionType = "multiple_choice";

/** A question as the marker sees it. */
export interface MarkableQuestion {
  type: QuestionType;
  correctIndex: number;
}

export interface QuestionMarker<A> {
  readonly type: QuestionType;
  mark(question: MarkableQuestion, answer: A): { correct: boolean };
}

/** Multiple choice: right when the chosen option is the correct one. */
export class MultipleChoiceMarker implements QuestionMarker<{ choice: number }> {
  readonly type = "multiple_choice" as const;
  mark(question: MarkableQuestion, answer: { choice: number }): { correct: boolean } {
    return { correct: answer.choice === question.correctIndex };
  }
}

/** One marker per question type. */
export class MarkerRegistry {
  private readonly markers = new Map<QuestionType, QuestionMarker<never>>();

  constructor(markers: QuestionMarker<never>[] = [new MultipleChoiceMarker() as QuestionMarker<never>]) {
    for (const m of markers) this.markers.set(m.type, m);
  }

  mark<A>(question: MarkableQuestion, answer: A): { correct: boolean } {
    const marker = this.markers.get(question.type) as QuestionMarker<A> | undefined;
    if (!marker) throw new Error(`No marker for ${question.type} questions`);
    return marker.mark(question, answer);
  }
}
