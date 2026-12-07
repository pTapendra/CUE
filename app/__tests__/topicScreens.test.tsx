import React from 'react';
import { Alert } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import App from '../App';
import { ApiClient } from '../src/api/client';
import type { Course, Item, SlidePick } from '../src/api/types';
import { pickSlides } from '../src/platform/pickSlides';
import { fakeServer, memoryStore } from '../test-support/fakeServer';
import { flush, isDisabled, press, tap, texts, type } from '../test-support/ui';

jest.mock('../src/platform/pickSlides', () => ({ pickSlides: jest.fn() }));
jest.useFakeTimers({ now: new Date(2026, 10, 2, 9, 0), doNotFake: ['nextTick', 'setImmediate'] });

type Server = ReturnType<typeof fakeServer>;
type Node = ReactTestRenderer.ReactTestInstance;

const LITTLE_TEXT =
  "Cue found little text in these slides. Scanned slides and text inside pictures can't be read. Add a note in your own words so quizzes have something to use.";
const courses: Course[] = [{ id: 'c-se', source: 'canvas', name: 'Software Engineering', code: 'CS 4350' }];

function exam(fields: Partial<Item> & Pick<Item, 'id' | 'title'>): Item {
  return {
    courseId: 'c-se',
    courseName: 'Software Engineering',
    source: 'canvas',
    kind: 'exam',
    dueAt: new Date(2026, 10, 20, 9).toISOString(),
    endsAt: null,
    allDay: false,
    studyMinutes: null,
    status: 'not_started',
    ...fields,
  };
}

const pdf: SlidePick = { uri: 'file:///cache/week3.pdf', name: 'Week 3.pdf', mimeType: 'application/pdf', size: 120_000 };

let tree: ReactTestRenderer.ReactTestRenderer | undefined;

/** Opens the course page's Topics tab. */
async function openTopics(setup?: (server: Server) => void) {
  const server = fakeServer();
  server.state.connected = true;
  server.state.courses = courses;
  server.state.items = [exam({ id: 'mid', title: 'Midterm' }), exam({ id: 'loose', title: 'Quiz day', courseId: null, courseName: null })];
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
  await press(tree!.root, 'Topics');
  await flush();
  return { server, root: tree!.root };
}

const posts = (server: Server, path: string) => server.state.calls.filter((c) => c.method === 'POST' && c.path === path);

afterEach(async () => {
  await act(async () => {
    tree?.unmount();
  });
  tree = undefined;
  (pickSlides as jest.Mock).mockReset();
  jest.restoreAllMocks();
});

/** Words that would invite the student to write notes or take quizzes. */
const NUDGES = /(why not|don't forget|remember to|you should|try adding|start by|get started|add your first|take a quiz|quiz yourself)/i;
const noNudges = (root: Node) => expect(texts(root).filter((t) => NUDGES.test(t))).toEqual([]);

describe('Topics on the course page', () => {
  it('shows a plain empty state with only Add material', async () => {
    const { root } = await openTopics();
    const shown = texts(root);
    expect(shown).toEqual(expect.arrayContaining(['Exams', 'Work', 'Topics', 'No topics yet.', 'Add material']));
    noNudges(root);
  });

  it('adds a note under a new topic, which then appears with its count', async () => {
    const { server, root } = await openTopics();
    await press(root, 'Add material');
    expect(texts(root)).toContain('Add material');
    expect(isDisabled(root, 'Save')).toBe(true);
    await type(root, 'e.g. Design patterns', 'Design patterns');
    await type(root, 'In your own words', 'Observer lets a subject notify its listeners.');
    noNudges(root);
    await press(root, 'Save');
    await flush();

    const [post] = posts(server, '/api/materials');
    expect(post!.body).toMatchObject({ courseId: 'c-se', topicName: 'Design patterns', note: 'Observer lets a subject notify its listeners.', examId: '' });
    expect(texts(root)).toEqual(expect.arrayContaining(['Design patterns', '1 item · Not quizzed yet']));
    expect(texts(root)).not.toContain('No topics yet.');
  });

  it('uploads a PDF and shows the little-text warning', async () => {
    const append = jest.spyOn(FormData.prototype, 'append');
    const { root, server } = await openTopics((s) => {
      s.state.upload = { ...s.state.upload, name: 'Week 3.pdf', littleText: true };
    });
    const bytes = jest.fn(async () => new Uint8Array([37, 80, 68, 70]));
    (pickSlides as jest.Mock).mockResolvedValue({ ...pdf, bytes });
    await press(root, 'Add material');
    await type(root, 'e.g. Design patterns', 'Scans');
    await press(root, 'Choose file');
    expect(texts(root)).toContain('Week 3.pdf');
    await press(root, 'Save');
    await flush();

    expect(append).toHaveBeenCalledWith('slides', { uri: pdf.uri, name: 'Week 3.pdf', type: 'application/pdf', bytes });
    expect(posts(server, '/api/materials')[0]!.body.slides).toBeDefined();
    expect(texts(root)).toContain(LITTLE_TEXT);
  });

  it('refuses a file over 25 MB without uploading it', async () => {
    const { root, server } = await openTopics();
    (pickSlides as jest.Mock).mockResolvedValue({ ...pdf, size: 26 * 1024 * 1024 });
    await press(root, 'Add material');
    await press(root, 'Choose file');
    expect(texts(root)).toContain('This file is too large. Cue reads slide files up to 25 MB.');
    expect(texts(root)).not.toContain('Week 3.pdf');
    expect(posts(server, '/api/materials')).toHaveLength(0);
  });

  it('keeps the note and shows the message when the server refuses the file', async () => {
    const { root } = await openTopics((s) => {
      s.state.upload.refuse = { status: 400, error: 'unreadable_file', message: "Cue can't read this file. Use a PDF or PowerPoint (.pptx) file." };
    });
    (pickSlides as jest.Mock).mockResolvedValue(pdf);
    await press(root, 'Add material');
    await type(root, 'e.g. Design patterns', 'Patterns');
    await type(root, 'In your own words', 'My careful note');
    await press(root, 'Choose file');
    await press(root, 'Save');
    await flush();

    const shown = texts(root);
    expect(shown).toContain("Cue can't read this file. Use a PDF or PowerPoint (.pptx) file.");
    expect(shown).toContain('Add material');
    const note = root.findAll((n) => n.props.placeholder === 'In your own words' && typeof n.props.onChangeText === 'function')[0]!;
    expect(note.props.value).toBe('My careful note');
  });

  it('puts a no-course exam in the course before saving material for it', async () => {
    const { root, server } = await openTopics();
    await press(root, 'Add material');
    await type(root, 'e.g. Design patterns', 'UML');
    await type(root, 'In your own words', 'Class diagrams');
    expect(texts(root)).toEqual(expect.arrayContaining(['Midterm', 'Quiz day · No course']));
    await tap(root, 'Quiz day · No course');
    expect(texts(root)).toContain('Saving puts this exam in CS 4350.');
    await press(root, 'Save');
    await flush();

    const patch = server.state.calls.findIndex((c) => c.method === 'PATCH' && c.path === '/api/items/loose');
    const post = server.state.calls.findIndex((c) => c.method === 'POST' && c.path === '/api/materials');
    expect(patch).toBeGreaterThanOrEqual(0);
    expect(server.state.calls[patch]!.body).toEqual({ courseId: 'c-se' });
    expect(post).toBeGreaterThan(patch);
    expect(server.state.calls[post]!.body.examId).toBe('loose');
  });
});

describe('A topic', () => {
  function withTopic(s: Server) {
    s.state.topics = [
      { id: 't-uml', courseId: 'c-se', name: 'UML' },
      { id: 't-test', courseId: 'c-se', name: 'Testing' },
    ];
    s.state.materials = [
      { id: 'm1', topicId: 't-uml', note: 'Class diagrams show structure.', slideName: null, slidePages: null, littleText: false, source: 'upload', examId: 'mid', examTitle: null, updatedAt: 'x', slideText: null },
      { id: 'm2', topicId: 't-uml', note: null, slideName: 'scan.pdf', slidePages: 4, littleText: true, source: 'upload', examId: null, examTitle: null, updatedAt: 'x', slideText: '' },
    ];
  }

  async function openUml() {
    const opened = await openTopics(withTopic);
    expect(texts(opened.root)).toEqual(expect.arrayContaining(['Testing', '0 items · Not quizzed yet', 'UML', '2 items · Not quizzed yet']));
    await press(opened.root, 'UML');
    await flush();
    return opened;
  }

  it('shows its material as cards, with the exam and the little-text line', async () => {
    const { root } = await openUml();
    const shown = texts(root);
    expect(shown).toEqual(
      expect.arrayContaining(['UML', 'Note', 'Class diagrams show structure.', 'For Midterm', 'scan.pdf', '4 pages', LITTLE_TEXT, 'Add material']),
    );
    noNudges(root);
  });

  it('edits a note in the material sheet, and shows what Cue read from slides', async () => {
    const { root, server } = await openUml();
    await press(root, 'Note');
    expect(texts(root)).toContain('Edit material');
    await type(root, 'In your own words', 'Class diagrams show the static structure.');
    await press(root, 'Save');
    await flush();
    const patch = server.state.calls.find((c) => c.method === 'PATCH' && c.path === '/api/materials/m1');
    expect(patch!.body).toMatchObject({ topicId: 't-uml', note: 'Class diagrams show the static structure.', examId: 'mid' });
    expect(texts(root)).toContain('Class diagrams show the static structure.');

    await press(root, 'scan.pdf');
    await press(root, 'What Cue read');
    await flush();
    expect(texts(root)).toEqual(expect.arrayContaining(['What Cue read', 'No text.']));
  });

  it('renames the topic', async () => {
    const { root, server } = await openUml();
    await press(root, 'Rename');
    await type(root, 'Topic name', 'UML diagrams');
    await press(root, 'Save name');
    await flush();
    expect(server.state.calls.find((c) => c.method === 'PATCH' && c.path === '/api/topics/t-uml')!.body).toEqual({ name: 'UML diagrams' });
    expect(texts(root)).toContain('UML diagrams');
  });

  it('asks before deleting the topic, then goes back to the course', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { root, server } = await openUml();
    await press(root, 'Delete topic');
    expect(server.state.calls.some((c) => c.method === 'DELETE')).toBe(false);
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => {
      await buttons.find((b) => b.text === 'Delete')!.onPress!();
    });
    await flush();
    expect(server.state.calls.some((c) => c.method === 'DELETE' && c.path === '/api/topics/t-uml')).toBe(true);
    expect(texts(root)).toEqual(expect.arrayContaining(['Topics', 'Testing']));
    expect(texts(root)).not.toContain('UML');
  });

  it('deletes one piece of material after asking', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { root, server } = await openUml();
    await press(root, 'scan.pdf');
    await press(root, 'Delete');
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => {
      await buttons.find((b) => b.text === 'Delete')!.onPress!();
    });
    await flush();
    expect(server.state.calls.some((c) => c.method === 'DELETE' && c.path === '/api/materials/m2')).toBe(true);
    expect(texts(root)).not.toContain('scan.pdf');
  });
});
