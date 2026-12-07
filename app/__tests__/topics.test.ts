import type { Item, Material } from '../src/api/types';
import { examChoices, examWeakTopics, lastQuizLabel, materialCountLabel, materialLines, noCourseLine, notePreview, tooLarge, topicMeta } from '../src/viewmodels/topics';

const now = new Date(2026, 10, 2, 9, 0);
const nov = (day: number) => new Date(2026, 10, day, 9).toISOString();

function item(fields: Partial<Item> & Pick<Item, 'id' | 'title'>): Item {
  return {
    courseId: null,
    courseName: null,
    source: 'manual',
    kind: 'exam',
    dueAt: null,
    endsAt: null,
    allDay: false,
    studyMinutes: null,
    status: 'not_started',
    ...fields,
  };
}

function material(fields: Partial<Material>): Material {
  return {
    id: 'm1',
    topicId: 't1',
    note: null,
    slideName: null,
    slidePages: null,
    littleText: false,
    source: 'upload',
    examId: null,
    examTitle: null,
    updatedAt: 'x',
    ...fields,
  };
}

describe('topic labels', () => {
  it('counts items', () => {
    expect(materialCountLabel(0)).toBe('0 items');
    expect(materialCountLabel(1)).toBe('1 item');
    expect(materialCountLabel(3)).toBe('3 items');
  });

  it('heads a card with the slide file, or Note, and lists pages and exam', () => {
    expect(materialLines(material({ note: 'x' }))).toEqual({ heading: 'Note', details: [] });
    expect(materialLines(material({ slideName: 'Week 3.pdf', slidePages: 12, examTitle: 'Midterm' }))).toEqual({
      heading: 'Week 3.pdf',
      details: ['12 pages', 'For Midterm'],
    });
    expect(materialLines(material({ slideName: 'One.pdf', slidePages: 1 })).details).toEqual(['1 page']);
  });

  it('shortens a long note to one line', () => {
    expect(notePreview('  Observer\n\npattern  ')).toBe('Observer pattern');
    const long = notePreview('word '.repeat(100), 20);
    expect(long.length).toBeLessThanOrEqual(20);
    expect(long.endsWith('…')).toBe(true);
  });

  it('names the course a no-course exam will be put in', () => {
    expect(noCourseLine({ id: 'c', source: 'manual', name: 'Statistics', code: 'STAT' })).toBe('Saving puts this exam in STAT.');
    expect(noCourseLine({ id: 'c', source: 'manual', name: 'Statistics', code: null })).toBe('Saving puts this exam in Statistics.');
  });

  it('knows a file over 25 MB is too large, and trusts a file with no size', () => {
    const pick = { uri: 'file:///a.pdf', name: 'a.pdf', mimeType: 'application/pdf' };
    expect(tooLarge({ ...pick, size: 25 * 1024 * 1024 })).toBe(false);
    expect(tooLarge({ ...pick, size: 25 * 1024 * 1024 + 1 })).toBe(true);
    expect(tooLarge({ ...pick, size: null })).toBe(false);
  });
});

describe('exam choices', () => {
  const items = [
    item({ id: 'final', title: 'Final', courseId: 'c1', dueAt: nov(20) }),
    item({ id: 'mid', title: 'Midterm', courseId: 'c1', dueAt: nov(5) }),
    item({ id: 'undated', title: 'Oral exam', courseId: 'c1' }),
    item({ id: 'past', title: 'Old quiz', courseId: 'c1', dueAt: nov(1) }),
    item({ id: 'other', title: 'DB final', courseId: 'c2', dueAt: nov(6) }),
    item({ id: 'loose', title: 'Quiz day', courseId: null, dueAt: nov(4) }),
    item({ id: 'hw', title: 'Homework', kind: 'assignment', courseId: 'c1', dueAt: nov(4) }),
  ];

  it("lists the course's exams ahead by date, then exams with no course; never other courses or assignments", () => {
    expect(examChoices(items, 'c1', now)).toEqual([
      { id: 'mid', title: 'Midterm', noCourse: false },
      { id: 'final', title: 'Final', noCourse: false },
      { id: 'undated', title: 'Oral exam', noCourse: false },
      { id: 'loose', title: 'Quiz day', noCourse: true },
    ]);
  });

  it('keeps a past exam the material is already for', () => {
    expect(examChoices(items, 'c1', now, 'past').map((e) => e.id)).toContain('past');
  });
});

describe('weak topics', () => {
  const result = (right: number, answered: number) => ({ right, answered, quizAt: 'x' });

  it('says how the last quiz went, or that there was none', () => {
    expect(lastQuizLabel(result(2, 5))).toBe('Last quiz: 2 of 5 right');
    expect(lastQuizLabel(null)).toBe('Not quizzed yet');
    expect(topicMeta({ id: 't', name: 'UML', materialCount: 3, lastResult: result(0, 1) })).toBe('3 items · Last quiz: 0 of 1 right');
  });

  it("keeps an exam's topics in the course's weakest-first order", () => {
    const topics = [
      { id: 'uml', name: 'UML', materialCount: 1, lastResult: result(0, 2) },
      { id: 'pat', name: 'Patterns', materialCount: 2, lastResult: result(1, 2) },
      { id: 'test', name: 'Testing', materialCount: 1, lastResult: null },
    ];
    const materials = [
      material({ id: 'a', topicId: 'test', examId: 'mid' }),
      material({ id: 'b', topicId: 'uml', examId: 'mid' }),
      material({ id: 'c', topicId: 'pat', examId: 'final' }),
    ];
    expect(examWeakTopics(topics, materials, 'mid').map((t) => t.id)).toEqual(['uml', 'test']);
    expect(examWeakTopics(topics, materials, 'none')).toEqual([]);
  });
});
