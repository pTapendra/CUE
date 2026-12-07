import type { Material, QuizScope } from '../src/api/types';
import { clampCount, groupByTopic, materialLabel, preselected, progressLabel, resultLines, scoreLabel, selectable } from '../src/viewmodels/quiz';

function material(fields: Partial<Material> & Pick<Material, 'id' | 'topicId'>): Material {
  return { note: 'A note', slideName: null, slidePages: null, littleText: false, source: 'upload', examId: null, examTitle: null, updatedAt: 'x', ...fields };
}

const all = [
  material({ id: 'a', topicId: 'uml', examId: 'mid' }),
  material({ id: 'b', topicId: 'uml' }),
  material({ id: 'c', topicId: 'test', examId: 'mid', slideName: 'Week 5.pdf' }),
  material({ id: 'd', topicId: 'test', examId: 'final' }),
];

describe('choosing material for a quiz', () => {
  const topic: QuizScope = { kind: 'topic', courseId: 'c1', topicId: 'uml' };
  const course: QuizScope = { kind: 'course', courseId: 'c1' };
  const exam: QuizScope = { kind: 'exam', courseId: 'c1', examId: 'mid' };

  it('offers only the exam’s material for an exam quiz, and all of the course otherwise', () => {
    expect(selectable(all, exam).map((m) => m.id)).toEqual(['a', 'c']);
    expect(selectable(all, course)).toHaveLength(4);
    expect(selectable(all, topic)).toHaveLength(4);
  });

  it('preselects the topic’s material, the whole course, or the exam’s', () => {
    expect(preselected(all, topic)).toEqual(['a', 'b']);
    expect(preselected(all, course)).toEqual(['a', 'b', 'c', 'd']);
    expect(preselected(all, exam)).toEqual(['a', 'c']);
  });

  it('groups material under its topic, topics by name', () => {
    const groups = groupByTopic(all, new Map([['uml', 'UML'], ['test', 'Testing']]));
    expect(groups.map((g) => [g.name, g.materials.map((m) => m.id)])).toEqual([
      ['Testing', ['c', 'd']],
      ['UML', ['a', 'b']],
    ]);
  });

  it('names material by its slide file or the start of its note', () => {
    expect(materialLabel(all[2]!)).toBe('Week 5.pdf');
    expect(materialLabel(material({ id: 'x', topicId: 't', note: 'word '.repeat(40) })).length).toBeLessThanOrEqual(60);
  });

  it('keeps the number of questions between 3 and 10', () => {
    expect([clampCount(1), clampCount(5), clampCount(12)]).toEqual([3, 5, 10]);
  });
});

describe('quiz labels', () => {
  it('says where the student is and how they did', () => {
    expect(progressLabel(2, 5)).toBe('Question 2 of 5');
    expect(scoreLabel(4, 5)).toBe('4 of 5 right');
    expect(resultLines({ right: 1, answered: 3, topics: [{ topicId: 't', name: 'UML', right: 0, answered: 2 }] })).toEqual({
      score: '1 of 3 right',
      topics: [{ name: 'UML', line: '0 of 2 right' }],
    });
    expect(resultLines({ right: 0, answered: 0, topics: [] }).score).toBe('No answers counted.');
  });
});
