import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import App from '../App';
import { ApiClient } from '../src/api/client';
import type { Course, Item } from '../src/api/types';
import { fakeServer, memoryStore, type FakeQuestion } from '../test-support/fakeServer';
import { flush, isDisabled, onScreen, press, tap, texts } from '../test-support/ui';

jest.mock('../src/platform/pickSlides', () => ({ pickSlides: jest.fn() }));
jest.useFakeTimers({ now: new Date(2026, 10, 2, 9, 0), doNotFake: ['nextTick', 'setImmediate'] });

type Server = ReturnType<typeof fakeServer>;
type Node = ReactTestRenderer.ReactTestInstance;

const courses: Course[] = [{ id: 'c-se', source: 'canvas', name: 'Software Engineering', code: 'CS 4350' }];

function exam(id: string, title: string): Item {
  return {
    id,
    title,
    courseId: 'c-se',
    courseName: 'Software Engineering',
    source: 'canvas',
    kind: 'exam',
    dueAt: new Date(2026, 10, 20, 9).toISOString(),
    endsAt: null,
    allDay: false,
    studyMinutes: null,
    status: 'not_started',
  };
}

const QUESTIONS: FakeQuestion[] = [
  {
    id: 'q1',
    prompt: 'What does the Observer pattern do?',
    options: ['Swaps algorithms', 'Notifies listeners', 'Wraps services', 'Builds objects'],
    correctIndex: 1,
    topicName: 'UML',
    explanation: 'A subject notifies its listeners when it changes.',
    quote: 'The Observer pattern lets a subject notify every listener.',
  },
  {
    id: 'q2',
    prompt: 'What does a class diagram show?',
    options: ['Timing', 'Deployment', 'Static structure', 'User stories'],
    correctIndex: 2,
    topicName: 'Testing',
    explanation: 'Class diagrams show structure.',
    quote: 'Class diagrams show the static structure of a system.',
  },
];

let tree: ReactTestRenderer.ReactTestRenderer | undefined;

/** Opens the app on the course page, with two topics of material: two pieces for the midterm, one for none. */
async function openCourse(setup?: (server: Server) => void) {
  const server = fakeServer();
  server.state.connected = true;
  server.state.courses = courses;
  server.state.items = [exam('mid', 'Midterm'), exam('final', 'Final')];
  server.state.topics = [
    { id: 't-uml', courseId: 'c-se', name: 'UML' },
    { id: 't-test', courseId: 'c-se', name: 'Testing' },
  ];
  const piece = (id: string, topicId: string, note: string, examId: string | null) => ({
    id,
    topicId,
    note,
    slideName: null,
    slidePages: null,
    littleText: false,
    source: 'upload' as const,
    examId,
    examTitle: null,
    updatedAt: 'x',
    slideText: null,
  });
  server.state.materials = [
    piece('m1', 't-uml', 'Observer notifies listeners.', 'mid'),
    piece('m2', 't-uml', 'Class diagrams show structure.', null),
    piece('m3', 't-test', 'Unit tests check one unit.', 'mid'),
  ];
  server.state.quiz.questions = QUESTIONS;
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

const checked = (root: Node, label: string) =>
  onScreen(root, (n) => n.props.accessibilityRole === 'checkbox' && n.props.accessibilityLabel === label)[0]!.props.accessibilityState.checked;
const quizPosts = (server: Server) => server.state.calls.filter((c) => c.method === 'POST' && c.path === '/api/quizzes');

afterEach(async () => {
  await act(async () => {
    tree?.unmount();
  });
  tree = undefined;
});

const NUDGES = /(why not|don't forget|remember to|you should|try adding|start by|get started|add your first|take a quiz|quiz yourself)/i;
const noNudges = (root: Node) => expect(texts(root).filter((t) => NUDGES.test(t))).toEqual([]);

describe('starting a quiz', () => {
  it('from a topic, with its material preselected and 5 questions', async () => {
    const { root, server } = await openCourse();
    await press(root, 'Topics');
    await flush();
    await press(root, 'UML');
    await flush();
    await press(root, 'Quiz me on this topic');
    await flush();

    expect(texts(root)).toEqual(expect.arrayContaining(['Quiz on UML', 'UML', 'Testing', 'Questions', 'Start quiz']));
    expect(checked(root, 'Observer notifies listeners.')).toBe(true);
    expect(checked(root, 'Class diagrams show structure.')).toBe(true);
    expect(checked(root, 'Unit tests check one unit.')).toBe(false);
    noNudges(root);

    await press(root, 'Unit tests check one unit.');
    await tap(root, 'Questions, more');
    await press(root, 'Start quiz');
    await flush();

    expect(quizPosts(server)[0]!.body).toEqual({ courseId: 'c-se', examId: null, materialIds: ['m1', 'm2', 'm3'], count: 6 });
    expect(texts(root)).toEqual(expect.arrayContaining(['Question 1 of 2', 'What does the Observer pattern do?', 'Notifies listeners']));
  });

  it('from an exam, offering only the exam’s material', async () => {
    const { root, server } = await openCourse();
    // Only the midterm has material, so only its card has Quiz me.
    expect(texts(root).filter((t) => t === 'Quiz me')).toHaveLength(1);
    await press(root, 'Quiz me');
    await flush();
    expect(texts(root)).toContain('Quiz on Midterm');
    expect(texts(root)).not.toContain('Class diagrams show structure.');
    await press(root, 'Start quiz');
    await flush();
    expect(quizPosts(server)[0]!.body).toEqual({ courseId: 'c-se', examId: 'mid', materialIds: ['m1', 'm3'], count: 5 });
  });

  it('from the course, with everything preselected; not offered without material', async () => {
    const { root, server } = await openCourse();
    await press(root, 'Topics');
    await flush();
    await press(root, 'Quiz me on this course');
    await flush();
    await press(root, 'Start quiz');
    await flush();
    expect(quizPosts(server)[0]!.body.materialIds).toEqual(['m1', 'm2', 'm3']);

    const empty = await openCourseWithout();
    await press(empty, 'Topics');
    await flush();
    expect(texts(empty)).not.toContain('Quiz me on this course');
    expect(texts(empty)).not.toContain('Quiz me');
  });

  it('can’t start with nothing chosen', async () => {
    const { root } = await openCourse();
    await press(root, 'Quiz me');
    await flush();
    await press(root, 'Observer notifies listeners.');
    await press(root, 'Unit tests check one unit.');
    expect(isDisabled(root, 'Start quiz')).toBe(true);
  });

  it('shows the daily limit and a failed quiz on the same screen, keeping the choice for Try again', async () => {
    const { root, server } = await openCourse((s) => {
      s.state.quiz.fail = { status: 429, error: 'quiz_limit', message: "You've made a lot of quizzes today. Try again tomorrow." };
    });
    await press(root, 'Quiz me');
    await flush();
    await press(root, 'Start quiz');
    await flush();
    expect(texts(root)).toEqual(expect.arrayContaining(["You've made a lot of quizzes today. Try again tomorrow.", 'Start quiz']));

    server.state.quiz.fail = { status: 502, error: 'questions_unavailable', message: "Cue couldn't make a quiz just now. Try again." };
    await press(root, 'Unit tests check one unit.');
    await press(root, 'Start quiz');
    await flush();
    expect(texts(root)).toContain("Cue couldn't make a quiz just now. Try again.");
    server.state.quiz.fail = null;
    await tap(root, 'Try again');
    await flush();
    const posts = quizPosts(server);
    expect(posts).toHaveLength(3);
    expect(posts[2]!.body.materialIds).toEqual(['m1']);
    expect(texts(root)).toContain('Question 1 of 2');
  });
});

/** The course page for a student with no material. */
async function openCourseWithout() {
  await act(async () => {
    tree?.unmount();
  });
  const { root } = await openCourse((s) => {
    s.state.materials = [];
  });
  return root;
}

describe('taking a quiz', () => {
  async function started(setup?: (server: Server) => void) {
    const opened = await openCourse(setup);
    await press(opened.root, 'Quiz me');
    await flush();
    await press(opened.root, 'Start quiz');
    await flush();
    return opened;
  }

  it('shows feedback after each answer, then the score per topic', async () => {
    const { root, server } = await started();
    await press(root, 'Swaps algorithms');
    await flush();
    expect(texts(root)).toEqual(
      expect.arrayContaining([
        'Not quite',
        'A subject notifies its listeners when it changes.',
        'From your material · UML',
        'The Observer pattern lets a subject notify every listener.',
        'Next',
      ]),
    );
    // Answered once: the options are now locked.
    await press(root, 'Notifies listeners');
    expect(server.state.calls.filter((c) => c.path.endsWith('/answer'))).toHaveLength(1);

    await press(root, 'Next');
    expect(texts(root)).toContain('Question 2 of 2');
    await press(root, 'Static structure');
    await flush();
    expect(texts(root)).toContain('Right');
    await press(root, 'See results');
    await flush();
    expect(texts(root)).toEqual(expect.arrayContaining(['1 of 2 right', 'UML', '0 of 1 right', 'Testing', '1 of 1 right', 'Done']));
    noNudges(root);
    await press(root, 'Done');
    await flush();
    expect(texts(root)).toContain('Software Engineering');
  });

  it('flags a question with the reason the student picks, or none', async () => {
    const { root, server } = await started();
    await press(root, 'Flag this question');
    expect(texts(root)).toEqual(
      expect.arrayContaining(["What's wrong with it?", 'Wrong answer', 'Not in my material', 'Unclear', 'Other', 'Flag without a reason', 'Cancel']),
    );
    await press(root, 'Cancel');
    expect(texts(root)).not.toContain('Unclear');
    expect(server.state.quiz.flagged).toEqual([]);

    await press(root, 'Flag this question');
    await press(root, 'Not in my material');
    await flush();
    expect(server.state.quiz.reasons).toEqual({ q1: 'not_in_material' });
    expect(texts(root)).toContain("Flagged. This question won't count.");

    await press(root, 'Notifies listeners');
    await flush();
    await press(root, 'Next');
    await press(root, 'Flag this question');
    await press(root, 'Flag without a reason');
    await flush();
    expect(server.state.quiz.reasons).toEqual({ q1: 'not_in_material', q2: null });
  });

  it('flags a question so it doesn’t count', async () => {
    const { root, server } = await started();
    await press(root, 'Flag this question');
    await press(root, 'Unclear');
    await flush();
    expect(server.state.calls.some((c) => c.method === 'POST' && c.path === '/api/quizzes/quiz-1/questions/q1/flag')).toBe(true);
    expect(texts(root)).toContain("Flagged. This question won't count.");
    await press(root, 'Notifies listeners');
    await flush();
    await press(root, 'Next');
    await press(root, 'Static structure');
    await flush();
    await press(root, 'See results');
    await flush();
    expect(texts(root)).toContain('1 of 1 right');
  });

  it('says when questions were made offline or from part of the material', async () => {
    const { root } = await started((s) => {
      s.state.quiz.generator = 'offline';
      s.state.quiz.trimmed = true;
    });
    expect(texts(root)).toEqual(
      expect.arrayContaining(['Practice questions made without the question service.', 'Cue used part of your material because it was long.']),
    );
  });
});
