import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import App from '../App';
import { ApiClient } from '../src/api/client';
import type { Course, Item } from '../src/api/types';
import type { FakeMaterial } from '../test-support/fakeServer';
import { fakeServer, memoryStore } from '../test-support/fakeServer';
import { flush, press, texts } from '../test-support/ui';

jest.mock('../src/platform/pickSlides', () => ({ pickSlides: jest.fn() }));
jest.useFakeTimers({ now: new Date(2026, 10, 2, 9, 0), doNotFake: ['nextTick', 'setImmediate'] });

type Server = ReturnType<typeof fakeServer>;

const course: Course = { id: 'c-se', source: 'manual', name: 'Software Engineering', code: 'CS 4350' };
const exam = (id: string, title: string, day: number): Item => ({
  id,
  courseId: 'c-se',
  courseName: 'Software Engineering',
  source: 'manual',
  kind: 'exam',
  title,
  dueAt: new Date(2026, 10, day, 9).toISOString(),
  endsAt: null,
  allDay: false,
  studyMinutes: null,
  status: 'not_started',
});
const note = (id: string, topicId: string, examId: string | null): FakeMaterial => ({
  id,
  topicId,
  note: `Note ${id}`,
  slideName: null,
  slidePages: null,
  littleText: false,
  source: 'upload',
  examId,
  examTitle: null,
  updatedAt: 'x',
  slideText: null,
});
const result = (right: number, answered: number, quizAt = '2026-11-01T10:00:00Z') => ({ right, answered, quizAt });

let tree: ReactTestRenderer.ReactTestRenderer | undefined;

/** Five topics: four with material for the midterm, three of them quizzed; the final has no material. */
async function openCourse(setup?: (s: Server) => void) {
  const server = fakeServer();
  server.state.connected = true;
  server.state.courses = [course];
  server.state.items = [exam('mid', 'Midterm', 20), exam('final', 'Final', 28)];
  server.state.topics = ['UML', 'Patterns', 'Testing', 'Agile', 'Ethics'].map((name) => ({ id: name.toLowerCase(), courseId: 'c-se', name }));
  server.state.materials = [note('m1', 'uml', 'mid'), note('m2', 'patterns', 'mid'), note('m3', 'testing', 'mid'), note('m4', 'agile', 'mid'), note('m5', 'ethics', null)];
  server.state.lastResults = { uml: result(1, 4), patterns: result(3, 4), testing: result(2, 4), ethics: result(0, 2) };
  setup?.(server);
  const client = new ApiClient('http://cue.test', memoryStore(), server.fetchImpl);
  await act(async () => {
    tree = ReactTestRenderer.create(<App client={client} />);
  });
  await flush();
  await press(tree!.root, 'Courses');
  await flush();
  await press(tree!.root, 'Software Engineering');
  await flush();
  return { server, root: tree!.root };
}

afterEach(async () => {
  await act(async () => {
    tree?.unmount();
  });
  tree = undefined;
});

describe('weak topics', () => {
  it('lists the Topics tab weakest first, with each last result or Not quizzed yet', async () => {
    const { root } = await openCourse();
    await press(root, 'Topics');
    await flush();
    const rows = texts(root).filter((t) => /^\d+ items? · /.test(t));
    expect(rows).toEqual([
      '1 item · Last quiz: 0 of 2 right',
      '1 item · Last quiz: 1 of 4 right',
      '1 item · Last quiz: 2 of 4 right',
      '1 item · Last quiz: 3 of 4 right',
      '1 item · Not quizzed yet',
    ]);
    const shown = texts(root);
    expect(shown.indexOf('Ethics')).toBeLessThan(shown.indexOf('UML'));
    expect(shown.indexOf('Patterns')).toBeLessThan(shown.indexOf('Agile'));
  });

  it("shows an exam's three weakest topics, and all of them on request", async () => {
    const { root } = await openCourse();
    await flush();
    let shown = texts(root);
    expect(shown).toContain('Weak topics');
    expect(shown).toEqual(expect.arrayContaining(['UML', 'Last quiz: 1 of 4 right', 'Testing', 'Last quiz: 2 of 4 right', 'Patterns', 'Last quiz: 3 of 4 right']));
    expect(shown).not.toContain('Agile');
    expect(shown).not.toContain('Ethics'); // not for this exam
    await press(root, 'Show all 4');
    shown = texts(root);
    expect(shown).toEqual(expect.arrayContaining(['Agile', 'Not quizzed yet']));
    expect(shown).not.toContain('Show all 4');
  });

  it('shows weak topics, Quiz me and Add material for this exam only for an exam with material', async () => {
    const { root } = await openCourse();
    await flush();
    const shown = texts(root);
    expect(shown.filter((t) => t === 'Weak topics')).toHaveLength(1);
    expect(shown.filter((t) => t === 'Quiz me')).toHaveLength(1);
    expect(shown.filter((t) => t === 'Add material for this exam')).toHaveLength(1);
  });

  it('adds material for the exam with the exam already chosen', async () => {
    const { root, server } = await openCourse();
    await flush();
    await press(root, 'Add material for this exam');
    const midterm = root.findAll((n) => n.props.accessibilityLabel === 'Midterm' && n.props.accessibilityState?.selected === true);
    expect(midterm.length).toBeGreaterThan(0);
    await press(root, 'UML');
    const input = root.findAll((n) => n.props.placeholder === 'In your own words' && typeof n.props.onChangeText === 'function')[0]!;
    await act(async () => input.props.onChangeText('Sequence diagrams'));
    await press(root, 'Save');
    await flush();
    const post = server.state.calls.find((c) => c.method === 'POST' && c.path === '/api/materials')!;
    expect(post.body).toMatchObject({ topicId: 'uml', examId: 'mid', note: 'Sequence diagrams' });
  });
});
