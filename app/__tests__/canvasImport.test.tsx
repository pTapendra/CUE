import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import App from '../App';
import { ApiClient } from '../src/api/client';
import type { Course, ImportResult, Item } from '../src/api/types';
import { addingLabel, fileDetails, fileSize, importProblems, toggleFile } from '../src/viewmodels/canvasImport';
import { fakeServer, memoryStore } from '../test-support/fakeServer';
import { flush, isDisabled, onScreen, press, tap, texts, type } from '../test-support/ui';

jest.mock('../src/platform/pickSlides', () => ({ pickSlides: jest.fn() }));
jest.useFakeTimers({ now: new Date(2026, 10, 2, 9, 0), doNotFake: ['nextTick', 'setImmediate'] });

type Server = ReturnType<typeof fakeServer>;
type Node = ReactTestRenderer.ReactTestInstance;

const canvasCourse: Course = { id: 'c-se', source: 'canvas', name: 'Software Engineering', code: 'CS 4350' };
const manualCourse: Course = { id: 'c-stat', source: 'manual', name: 'Statistics', code: null };
const MB = 1024 * 1024;
const files = [
  { id: 'f3', name: 'Week 3 - Design patterns.pdf', size: 1.5 * MB, updatedAt: '2026-10-15T00:00:00Z', foundIn: 'Week 3' },
  { id: 'f1', name: 'Week 1 - Introduction.pdf', size: 300 * 1024, updatedAt: '2026-09-01T00:00:00Z', foundIn: 'Files' },
  { id: 'f9', name: 'Old notes.pdf', size: 2 * MB, updatedAt: '2026-08-01T00:00:00Z', foundIn: 'Files' },
];

const midterm: Item = {
  id: 'mid',
  courseId: 'c-se',
  courseName: 'Software Engineering',
  source: 'canvas',
  kind: 'exam',
  title: 'Midterm',
  dueAt: new Date(2026, 10, 20, 9).toISOString(),
  endsAt: null,
  allDay: false,
  studyMinutes: null,
  status: 'not_started',
};

let tree: ReactTestRenderer.ReactTestRenderer | undefined;

/** Opens a course's Topics tab, then the Add material sheet. */
async function openSheet(course: Course = canvasCourse, setup?: (server: Server) => void) {
  const server = fakeServer();
  server.state.connected = true;
  server.state.courses = [course];
  server.state.items = [midterm];
  server.state.canvas.files = files;
  setup?.(server);
  const client = new ApiClient('http://cue.test', memoryStore(), server.fetchImpl);
  await act(async () => {
    tree = ReactTestRenderer.create(<App client={client} />);
  });
  await flush();
  await press(tree!.root, 'Courses');
  await flush();
  await press(tree!.root, course.name);
  await flush();
  await press(tree!.root, 'Topics');
  await flush();
  await press(tree!.root, 'Add material');
  return { server, root: tree!.root };
}

async function openImport(root: Node) {
  await press(root, 'Import from Canvas');
  await flush();
}

const imports = (server: Server) => server.state.calls.filter((c) => c.method === 'POST' && c.path === '/api/materials/import');
const checked = (root: Node, name: string) =>
  !!onScreen(root, (n) => n.props.accessibilityRole === 'checkbox' && n.props.accessibilityLabel === name)[0]?.props.accessibilityState?.checked;

afterEach(async () => {
  await act(async () => {
    tree?.unmount();
  });
  tree = undefined;
});

/** Words that would invite the student to import or take quizzes. */
const NUDGES = /(why not|don't forget|remember to|you should|try adding|start by|get started|add your first|take a quiz|quiz yourself|import more)/i;

describe('import helpers', () => {
  it('shows sizes and where a file is', () => {
    expect(fileSize(300 * 1024)).toBe('300 KB');
    expect(fileSize(1.5 * MB)).toBe('1.5 MB');
    expect(fileSize(2 * MB)).toBe('2 MB');
    expect(fileSize(10)).toBe('1 KB');
    expect(fileDetails({ ...files[0]!, alreadyAdded: false })).toBe('1.5 MB · Week 3');
    expect(addingLabel(3)).toBe('Adding 3 files…');
  });

  it('picks at most five, and one replaces the other when only one is allowed', () => {
    expect(toggleFile(['a'], 'b', 5)).toEqual(['a', 'b']);
    expect(toggleFile(['a', 'b'], 'a', 5)).toEqual(['b']);
    expect(toggleFile(['1', '2', '3', '4', '5'], '6', 5)).toEqual(['1', '2', '3', '4', '5']);
    expect(toggleFile(['a'], 'b', 1)).toEqual(['b']);
  });

  it('says how many were added and why each other file was not', () => {
    const ok = (id: string): ImportResult => ({ canvasFileId: id, material: null, warning: null, error: null });
    const bad = (id: string, message: string): ImportResult => ({ canvasFileId: id, material: null, warning: null, error: { error: 'x', message } });
    const names = new Map([
      ['a', 'A.pdf'],
      ['b', 'B.pdf'],
    ]);
    expect(importProblems([ok('a'), ok('c'), bad('b', 'This file is no longer in Canvas.')], names)).toBe(
      "2 added. 1 couldn't be added.\nB.pdf: This file is no longer in Canvas.",
    );
    expect(importProblems([bad('a', 'Locked.'), bad('b', 'Gone.')], names)).toBe("2 files couldn't be added.\nA.pdf: Locked.\nB.pdf: Gone.");
    expect(importProblems([bad('a', 'This file is already in this topic.')], names)).toBe('This file is already in this topic.');
  });
});

describe('Import from Canvas', () => {
  it('is offered only for a course from Canvas', async () => {
    const canvas = await openSheet();
    expect(texts(canvas.root)).toContain('Import from Canvas');
    await act(async () => tree!.unmount());
    const manual = await openSheet(manualCourse);
    expect(texts(manual.root)).not.toContain('Import from Canvas');
    expect(texts(manual.root)).toContain('Choose file');
  });

  it("lists the course's files with size and where they are, without nudging", async () => {
    const { root, server } = await openSheet();
    await openImport(root);
    const shown = texts(root);
    expect(shown).toEqual(
      expect.arrayContaining([
        'Import from Canvas',
        'Up to 5 files at a time.',
        'Week 3 - Design patterns.pdf',
        '1.5 MB · Week 3',
        'Week 1 - Introduction.pdf',
        '300 KB · Files',
      ]),
    );
    expect(shown.filter((t) => NUDGES.test(t))).toEqual([]);
    expect(server.state.calls.find((c) => c.path === '/api/courses/c-se/canvas-files')!.query).toEqual({});
    expect(isDisabled(root, 'Add')).toBe(true);
  });

  it('adds one file like an upload, with the note, under a new topic', async () => {
    const { root, server } = await openSheet();
    await type(root, 'e.g. Design patterns', 'Patterns');
    await type(root, 'In your own words', 'Observer notifies listeners.');
    await openImport(root);
    await tap(root, 'Week 3 - Design patterns.pdf');
    await press(root, 'Add');
    expect(texts(root)).not.toContain('Up to 5 files at a time.');
    expect(texts(root)).toContain('Week 3 - Design patterns.pdf');
    await press(root, 'Save');
    await flush();

    expect(imports(server)[0]!.body).toEqual({
      courseId: 'c-se',
      topicName: 'Patterns',
      examId: null,
      note: 'Observer notifies listeners.',
      canvasFileIds: ['f3'],
    });
    expect(texts(root)).toEqual(expect.arrayContaining(['Patterns', '1 item · Not quizzed yet']));
    expect(texts(root)).not.toContain('Import from Canvas');
  });

  it('adds several files each as its own material, without the note', async () => {
    const { root, server } = await openSheet();
    await type(root, 'e.g. Design patterns', 'Weeks');
    await openImport(root);
    await tap(root, 'Week 3 - Design patterns.pdf');
    await tap(root, 'Week 1 - Introduction.pdf');
    await press(root, 'Add');
    expect(texts(root)).toContain('Each file is added as its own material.');
    expect(onScreen(root, (n) => n.props.placeholder === 'In your own words')).toHaveLength(0);
    await tap(root, 'Midterm');
    await press(root, 'Save');
    await flush();

    expect(imports(server)[0]!.body).toEqual({ courseId: 'c-se', topicName: 'Weeks', examId: 'mid', note: null, canvasFileIds: ['f3', 'f1'] });
    expect(texts(root)).toEqual(expect.arrayContaining(['Weeks', '2 items · Not quizzed yet']));
  });

  it('keeps the sheet open and says which files could not be added, and why', async () => {
    const { root } = await openSheet(canvasCourse, (s) => {
      s.state.canvas.refuse.f9 = { error: 'canvas_file_locked', message: "This file is locked in Canvas, so Cue can't read it." };
    });
    await type(root, 'e.g. Design patterns', 'Mixed');
    await openImport(root);
    await tap(root, 'Week 1 - Introduction.pdf');
    await tap(root, 'Old notes.pdf');
    await press(root, 'Add');
    await press(root, 'Save');
    await flush();

    expect(texts(root)).toContain("1 added. 1 couldn't be added.\nOld notes.pdf: This file is locked in Canvas, so Cue can't read it.");
    expect(texts(root)).toContain('Add material');
  });

  it('shows files the topic already has as Already added, and they cannot be picked', async () => {
    const { root, server } = await openSheet(canvasCourse, (s) => {
      s.state.topics = [{ id: 't-pat', courseId: 'c-se', name: 'Patterns' }];
      s.state.materials = [
        {
          id: 'm1',
          topicId: 't-pat',
          note: null,
          slideName: 'Week 3 - Design patterns.pdf',
          slidePages: 3,
          littleText: false,
          source: 'canvas',
          canvasFileId: 'f3',
          examId: null,
          examTitle: null,
          updatedAt: 'x',
          slideText: 'x',
        },
      ];
    });
    await tap(root, 'Patterns');
    await openImport(root);
    expect(server.state.calls.filter((c) => c.path === '/api/courses/c-se/canvas-files').at(-1)!.query).toEqual({ topicId: 't-pat' });
    expect(texts(root)).toContain('Already added');
    await tap(root, 'Week 3 - Design patterns.pdf');
    expect(checked(root, 'Week 3 - Design patterns.pdf')).toBe(false);
  });

  it('says when Canvas no longer accepts Cue, and offers Settings', async () => {
    const { root } = await openSheet(canvasCourse, (s) => {
      s.state.canvas.listFail = { status: 409, error: 'canvas_token_rejected', message: 'x' };
    });
    await openImport(root);
    expect(texts(root)).toContain("Canvas no longer accepts Cue's access. Connect again.");
    await press(root, 'Settings');
    await flush();
    expect(texts(root)).toContain('Disconnect Canvas');
    expect(texts(root)).not.toContain('Import from Canvas');
  });

  it('says when Canvas is not responding, and tries again', async () => {
    const { root, server } = await openSheet(canvasCourse, (s) => {
      s.state.canvas.listFail = { status: 502, error: 'canvas_unavailable', message: 'HTTP 503' };
    });
    await openImport(root);
    expect(texts(root)).toContain('Canvas is not responding right now. Try again later.');
    server.state.canvas.listFail = null;
    await tap(root, 'Try again');
    await flush();
    expect(texts(root)).toContain('Week 1 - Introduction.pdf');
  });

  it('says plainly when the course has no files', async () => {
    const { root } = await openSheet(canvasCourse, (s) => {
      s.state.canvas.files = [];
    });
    await openImport(root);
    expect(texts(root)).toContain('No PDF or PowerPoint files found for this course in Canvas.');
  });
});

describe('Replacing slides from Canvas', () => {
  it('picks one file and replaces the slides of the material being edited', async () => {
    const server = fakeServer();
    server.state.connected = true;
    server.state.courses = [canvasCourse];
    server.state.items = [midterm];
    server.state.canvas.files = files;
    server.state.topics = [{ id: 't-pat', courseId: 'c-se', name: 'Patterns' }];
    server.state.materials = [
      { id: 'm1', topicId: 't-pat', note: 'My note', slideName: null, slidePages: null, littleText: false, source: 'upload', examId: null, examTitle: null, updatedAt: 'x', slideText: null },
    ];
    const client = new ApiClient('http://cue.test', memoryStore(), server.fetchImpl);
    await act(async () => {
      tree = ReactTestRenderer.create(<App client={client} />);
    });
    await flush();
    const root = tree!.root;
    await press(root, 'Courses');
    await flush();
    await press(root, 'Software Engineering');
    await flush();
    await press(root, 'Topics');
    await flush();
    await press(root, 'Patterns');
    await flush();
    await press(root, 'Note');
    await openImport(root);
    expect(texts(root)).not.toContain('Up to 5 files at a time.');
    await tap(root, 'Week 1 - Introduction.pdf');
    await tap(root, 'Week 3 - Design patterns.pdf');
    expect(checked(root, 'Week 1 - Introduction.pdf')).toBe(false);
    await press(root, 'Add');
    await press(root, 'Save');
    await flush();

    const patch = server.state.calls.find((c) => c.method === 'PATCH' && c.path === '/api/materials/m1')!;
    expect(patch.body).toEqual({ topicId: 't-pat', note: 'My note', examId: null, canvasFileId: 'f3' });
    expect(texts(root)).toContain('Week 3 - Design patterns.pdf');
  });
});
