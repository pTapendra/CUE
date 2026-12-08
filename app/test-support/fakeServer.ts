import type { CanvasFile, ChangedItem, Course, Item, Material, PlannerSettings, ProposedItem, Reminder, ReminderSettings, RemovedItem, Shortfall, StudyBlock } from '../src/api/types';

export type FakeTopic = { id: string; courseId: string; name: string };
export type FakeMaterial = Material & { slideText: string | null; canvasFileId?: string };

export type FakeQuestion = { id: string; prompt: string; options: string[]; correctIndex: number; topicName: string; explanation: string; quote: string };

type Handler = (body: any, url: URL) => { status: number; body?: unknown };

/** A tiny in-memory stand-in for the Cue server, answering through `fetch`. */
export function fakeServer() {
  let nextId = 1;
  let nextDevice = 1;
  let switched = false; // a switch reply was sent: the old device tokens stop working
  const state = {
    connected: false,
    loginAvailable: false,
    /** The Canvas address the login screen opens. */
    loginUrl: 'https://canvas.test',
    /** The account has a Canvas identity (the connection reports `linked`). */
    linked: false,
    /** When set, a login or token connect switches the phone to the account with this device token. */
    switchToken: null as string | null,
    /** When set, DELETE /api/device fails with a 401 (the server no longer knows the token). */
    logoutUnauthorized: false,
    /** When set, DELETE /api/account fails with a 500. */
    deleteFails: false,
    /** When set, POST /api/devices fails with a 500 (no new account can be made). */
    devicesFail: false,
    /** When set, the next syncs fail with this error (a successful login clears it). */
    syncError: null as { status: number; error: string } | null,
    /** When Canvas was last synced, as the connection reports it. */
    lastSyncedAt: null as string | null,
    courses: [] as Course[],
    items: [] as Item[],
    blocks: [] as StudyBlock[],
    shortfalls: [] as Shortfall[],
    settings: {
      timeZone: null,
      dailyLimitMinutes: 180,
      windows: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        enabled: true,
        start: weekday >= 1 && weekday <= 5 ? '18:00' : '10:00',
        end: weekday >= 1 && weekday <= 5 ? '22:00' : '16:00',
      })),
    } as PlannerSettings,
    preview: {
      syncId: '11111111-1111-4111-8111-111111111111',
      newItems: [
        { key: 'assignment:1', courseName: 'Databases', kind: 'assignment', title: 'SQL homework', dueAt: '2026-11-03T22:00:00.000Z', needsDate: false },
        { key: 'assignment:2', courseName: 'Software Engineering', kind: 'exam', title: 'Midterm Exam', dueAt: null, needsDate: true },
      ] as ProposedItem[],
      changed: [] as ChangedItem[],
      removed: [] as RemovedItem[],
      skipped: [] as ProposedItem[],
    },
    topics: [] as FakeTopic[],
    /** The last quiz result of each topic, by topic ID. */
    lastResults: {} as Record<string, { right: number; answered: number; quizAt: string }>,
    materials: [] as FakeMaterial[],
    /** How an uploaded slide file reads: its name and pages, whether it has little text, or a refusal. */
    upload: { name: 'slides.pdf', pages: 3, littleText: false, text: 'Slide text', refuse: null as { status: number; error: string; message: string } | null },
    /** The course's files in Canvas; `refuse` turns an import of a file into that error; `listFail` refuses the list. */
    canvas: {
      files: [] as Omit<CanvasFile, 'alreadyAdded'>[],
      refuse: {} as Record<string, { error: string; message: string }>,
      listFail: null as { status: number; error: string; message: string } | null,
    },
    /** The quiz POST /api/quizzes makes; `fail` refuses it instead. Answers and flags are recorded. */
    quiz: {
      generator: 'claude' as 'claude' | 'offline',
      trimmed: false,
      questions: [] as FakeQuestion[],
      fail: null as { status: number; error: string; message: string } | null,
      answers: {} as Record<string, number>,
      flagged: [] as string[],
      /** The reason sent with each flag, by question ID. */
      reasons: {} as Record<string, string | null>,
    },
    /**
     * Reminders: the phone's schedule is a start reminder and a follow-up for each accepted block that hasn't
     * started (ids "<block>:start" and "<block>:follow_up"; the server's own rules are tested on the server). The
     * inbox is what a test puts in it. Answered and dismissed ones leave it.
     */
    reminders: {
      settings: { enabled: true, quietStart: '22:00', quietEnd: '08:00', maxPerDay: 4 } as ReminderSettings,
      inbox: [] as Reminder[],
      answered: {} as Record<string, string>,
      dismissed: [] as string[],
    },
    calls: [] as { method: string; path: string; query: Record<string, string>; body: any; auth: string | null }[],
  };

  /** A reminder for an accepted block, as the server lists it. */
  function reminderOf(b: StudyBlock, kind: Reminder['kind']): Reminder {
    const item = state.items.find((i) => i.id === b.itemId);
    const due = kind === 'start' ? b.startsAt : b.endsAt;
    return {
      id: `${b.id}:${kind}`,
      kind,
      dueAt: due,
      notifyAt: state.reminders.settings.enabled ? due : null,
      held: state.reminders.settings.enabled ? null : 'off',
      itemId: b.itemId,
      itemTitle: b.itemTitle,
      courseName: b.courseName,
      itemStatus: item?.status ?? 'not_started',
      blockId: b.id,
      blockStartsAt: b.startsAt,
      blockEndsAt: b.endsAt,
      blockIndex: b.index,
      blockTotal: b.total,
    };
  }

  function reminderRoute(method: string, path: string, body: any): { status: number; body?: unknown } | null {
    const r = state.reminders;
    if (method === 'GET' && path === '/api/reminders') {
      const now = Date.now();
      const schedule = r.settings.enabled
        ? state.blocks
            .filter((b) => b.state === 'accepted' && Date.parse(b.startsAt) > now)
            .flatMap((b) => [reminderOf(b, 'start'), reminderOf(b, 'follow_up')])
        : [];
      const inbox = r.inbox
        .filter((x) => !(x.id in r.answered) && !r.dismissed.includes(x.id))
        .map((x) => ({ ...x, itemStatus: state.items.find((i) => i.id === x.itemId)?.status ?? x.itemStatus }));
      return { status: 200, body: { settings: r.settings, schedule, inbox } };
    }
    if (method === 'PUT' && path === '/api/reminders/settings') {
      if (body.quietStart === body.quietEnd) {
        return { status: 400, body: { error: 'invalid_quiet_hours', message: 'Quiet hours must start and end at different times.' } };
      }
      r.settings = { ...r.settings, enabled: body.enabled, quietStart: body.quietStart, quietEnd: body.quietEnd };
      return { status: 200, body: { settings: r.settings } };
    }
    const m = /^\/api\/reminders\/([^/]+)\/(answer|dismiss)$/.exec(path);
    if (method === 'POST' && m) {
      const reminder = r.inbox.find((x) => x.id === decodeURIComponent(m[1]!));
      if (!reminder) return notFound;
      if (m[2] === 'dismiss') {
        r.dismissed.push(reminder.id);
        return { status: 204 };
      }
      if (reminder.kind !== 'follow_up') return { status: 400, body: { error: 'not_a_follow_up', message: 'x' } };
      r.answered[reminder.id] = body.status;
      const item = state.items.find((i) => i.id === reminder.itemId);
      if (item) item.status = body.status;
      return { status: 200, body: { item } };
    }
    return null;
  }

  const LITTLE =
    "Cue found little text in these slides. Scanned slides and text inside pictures can't be read. Add a note in your own words so quizzes have something to use.";
  const notFound = { status: 404, body: { error: 'not_found', message: 'nope' } };

  function summary(m: FakeMaterial): Material {
    const rest: Material & { slideText?: string | null } = { ...m };
    delete rest.slideText;
    delete (rest as FakeMaterial).canvasFileId;
    return { ...rest, examTitle: m.examId ? (state.items.find((i) => i.id === m.examId)?.title ?? null) : null };
  }

  /** Topics and material, as the real server answers them (only what the app uses). */
  function materialRoute(method: string, path: string, body: any, query: Record<string, string> = {}): { status: number; body?: unknown } | null {
    let m: RegExpExecArray | null;
    if ((m = /^\/api\/courses\/([^/]+)\/topics$/.exec(path))) {
      const courseId = m[1]!;
      if (method === 'GET') {
        // Weakest first, as the server orders them; never-quizzed topics last, by name.
        const share = (r: { right: number; answered: number }) => r.right / r.answered;
        const topics = state.topics
          .filter((t) => t.courseId === courseId)
          .map((t) => ({
            id: t.id,
            name: t.name,
            materialCount: state.materials.filter((x) => x.topicId === t.id).length,
            lastResult: state.lastResults[t.id] ?? null,
          }))
          .sort((a, b) => {
            const x = a.lastResult;
            const y = b.lastResult;
            if (!x || !y) return x ? -1 : y ? 1 : a.name.localeCompare(b.name);
            return share(x) - share(y) || x.quizAt.localeCompare(y.quizAt) || a.name.localeCompare(b.name);
          });
        return { status: 200, body: { topics } };
      }
      if (state.topics.some((t) => t.courseId === courseId && t.name.toLowerCase() === body.name.toLowerCase())) {
        return { status: 409, body: { error: 'topic_exists', message: 'exists' } };
      }
      const topic = { id: `topic-${nextId++}`, courseId, name: body.name };
      state.topics.push(topic);
      return { status: 201, body: { ...topic, createdAt: 'x', updatedAt: 'x' } };
    }
    if ((m = /^\/api\/courses\/([^/]+)\/material$/.exec(path))) {
      const ids = state.topics.filter((t) => t.courseId === m![1]).map((t) => t.id);
      return { status: 200, body: { materials: state.materials.filter((x) => ids.includes(x.topicId)).map(summary) } };
    }
    if ((m = /^\/api\/topics\/([^/]+)$/.exec(path))) {
      const topic = state.topics.find((t) => t.id === m![1]);
      if (!topic) return notFound;
      if (method === 'GET') {
        return { status: 200, body: { topic: { ...topic, createdAt: 'x', updatedAt: 'x' }, materials: state.materials.filter((x) => x.topicId === topic.id).map(summary) } };
      }
      if (method === 'PATCH') {
        topic.name = body.name;
        return { status: 200, body: { ...topic, createdAt: 'x', updatedAt: 'x' } };
      }
      state.topics.splice(state.topics.indexOf(topic), 1);
      state.materials = state.materials.filter((x) => x.topicId !== topic.id);
      return { status: 204 };
    }
    if ((m = /^\/api\/courses\/([^/]+)\/canvas-files$/.exec(path))) {
      if (state.canvas.listFail) return { status: state.canvas.listFail.status, body: { error: state.canvas.listFail.error, message: state.canvas.listFail.message } };
      const topicId = query.topicId ?? null;
      const imported = new Set(state.materials.filter((x) => x.topicId === topicId && x.canvasFileId).map((x) => x.canvasFileId));
      return { status: 200, body: { files: state.canvas.files.map((f) => ({ ...f, alreadyAdded: imported.has(f.id) })) } };
    }
    if (path === '/api/materials/import' && method === 'POST') {
      let topicId: string = body.topicId;
      const results = (body.canvasFileIds as string[]).map((fileId) => {
        const refusal = state.canvas.refuse[fileId];
        const f = state.canvas.files.find((x) => x.id === fileId);
        if (refusal || !f) return { canvasFileId: fileId, material: null, warning: null, error: refusal ?? { error: 'canvas_file_gone', message: 'This file is no longer in Canvas.' } };
        if (!topicId) {
          const found = state.topics.find((t) => t.courseId === body.courseId && t.name.toLowerCase() === body.topicName.toLowerCase());
          const topic = found ?? { id: `topic-${nextId++}`, courseId: body.courseId, name: body.topicName };
          if (!found) state.topics.push(topic);
          topicId = topic.id;
        }
        const material: FakeMaterial = {
          id: `material-${nextId++}`,
          topicId,
          note: body.note?.trim() ? body.note.trim() : null,
          slideName: f.name,
          slidePages: 2,
          littleText: false,
          source: 'canvas',
          canvasFileId: f.id,
          examId: body.examId || null,
          examTitle: null,
          updatedAt: 'x',
          slideText: `Text of ${f.name}`,
        };
        state.materials.push(material);
        return { canvasFileId: fileId, material: summary(material), warning: null, error: null };
      });
      return { status: 200, body: { results } };
    }
    if (path === '/api/materials' || /^\/api\/materials\/[^/]+$/.test(path)) {
      const id = path.split('/')[3];
      const saved = id ? state.materials.find((x) => x.id === id) : undefined;
      if (id && !saved) return notFound;
      if (method === 'GET') return { status: 200, body: saved };
      if (method === 'DELETE') {
        state.materials.splice(state.materials.indexOf(saved!), 1);
        return { status: 204 };
      }
      const file = body.slides !== undefined;
      if (file && state.upload.refuse) {
        return { status: state.upload.refuse.status, body: { error: state.upload.refuse.error, message: state.upload.refuse.message } };
      }
      let topicId: string = body.topicId ?? saved?.topicId;
      if (!topicId) {
        const found = state.topics.find((t) => t.courseId === body.courseId && t.name.toLowerCase() === body.topicName.toLowerCase());
        const topic = found ?? { id: `topic-${nextId++}`, courseId: body.courseId, name: body.topicName };
        if (!found) state.topics.push(topic);
        topicId = topic.id;
      }
      const slides = file
        ? { slideName: state.upload.name, slidePages: state.upload.pages, littleText: state.upload.littleText, slideText: state.upload.text }
        : body.removeSlides
          ? { slideName: null, slidePages: null, littleText: false, slideText: null }
          : saved
            ? { slideName: saved.slideName, slidePages: saved.slidePages, littleText: saved.littleText, slideText: saved.slideText }
            : { slideName: null, slidePages: null, littleText: false, slideText: null };
      const fromCanvas = body.canvasFileId ? state.canvas.files.find((f) => f.id === body.canvasFileId) : undefined;
      const canvasSlides = fromCanvas
        ? { slideName: fromCanvas.name, slidePages: 2, littleText: false, slideText: `Text of ${fromCanvas.name}`, source: 'canvas' as const }
        : null;
      const material: FakeMaterial = {
        id: saved?.id ?? `material-${nextId++}`,
        topicId,
        note: body.note?.trim() ? body.note.trim() : null,
        examId: body.examId || null,
        examTitle: null,
        updatedAt: 'x',
        source: file || body.removeSlides ? 'upload' : (saved?.source ?? 'upload'),
        ...slides,
        ...canvasSlides,
      };
      if (saved) state.materials[state.materials.indexOf(saved)] = material;
      else state.materials.push(material);
      return { status: saved ? 200 : 201, body: { material: summary(material), warning: file && slides.littleText ? LITTLE : null } };
    }
    return null;
  }

  /** Quizzes, as the real server answers them (only what the app uses). */
  function quizRoute(method: string, path: string, body?: { reason?: string | null }): { status: number; body?: unknown } | null {
    const q = state.quiz;
    if (method === 'POST' && path === '/api/quizzes') {
      if (q.fail) return { status: q.fail.status, body: { error: q.fail.error, message: q.fail.message } };
      const questions = q.questions.map((x, i) => ({ id: x.id, position: i + 1, prompt: x.prompt, options: x.options, topicName: x.topicName }));
      return { status: 201, body: { id: 'quiz-1', generator: q.generator, trimmed: q.trimmed, discarded: 0, questions } };
    }
    let m: RegExpExecArray | null;
    if ((m = /^\/api\/quizzes\/[^/]+\/questions\/([^/]+)\/(answer|flag)$/.exec(path))) {
      const question = q.questions.find((x) => x.id === m![1]);
      if (!question) return notFound;
      if (m[2] === 'flag') {
        q.flagged.push(question.id);
        q.reasons[question.id] = body?.reason ?? null;
        return { status: 204 };
      }
      if (question.id in q.answers) return { status: 409, body: { error: 'already_answered', message: 'x' } };
      return null; // the answer itself needs the body: see `answer`
    }
    if ((m = /^\/api\/quizzes\/[^/]+\/result$/.exec(path))) {
      const counted = q.questions.filter((x) => x.id in q.answers && !q.flagged.includes(x.id));
      const topics = new Map<string, { topicId: string; name: string; right: number; answered: number }>();
      for (const x of counted) {
        const t = topics.get(x.topicName) ?? { topicId: x.topicName, name: x.topicName, right: 0, answered: 0 };
        t.answered++;
        if (q.answers[x.id] === x.correctIndex) t.right++;
        topics.set(x.topicName, t);
      }
      const list = [...topics.values()].sort((a, b) => a.right / a.answered - b.right / b.answered || a.name.localeCompare(b.name));
      return { status: 200, body: { right: list.reduce((n, t) => n + t.right, 0), answered: counted.length, topics: list } };
    }
    return null;
  }

  function answer(path: string, body: any): { status: number; body?: unknown } | null {
    const m = /^\/api\/quizzes\/[^/]+\/questions\/([^/]+)\/answer$/.exec(path);
    const question = m ? state.quiz.questions.find((x) => x.id === m[1]) : undefined;
    if (!question) return null;
    state.quiz.answers[question.id] = body.choice;
    const { correctIndex, explanation, quote, topicName } = question;
    return { status: 200, body: { correct: body.choice === correctIndex, correctIndex, explanation, quote, topicName } };
  }

  /** The `deviceToken` a login or token connect replies with when it switches the phone's account. */
  function switchReply() {
    if (state.switchToken === null) return {};
    switched = true;
    return { deviceToken: state.switchToken };
  }

  const routes: Record<string, Handler> = {
    'GET /health': () => ({ status: 200, body: { ok: true, service: 'cue' } }),
    // Each new account gets its own token: device-1, then device-2 after "Delete all my data".
    'POST /api/devices': () =>
      state.devicesFail
        ? { status: 500, body: { error: 'server_error', message: 'x' } }
        : { status: 201, body: { deviceToken: `device-${nextDevice++}` } },
    'GET /api/canvas/connection': () => ({
      status: 200,
      body: {
        connected: state.connected,
        baseUrl: state.connected ? 'https://s.instructure.com' : null,
        lastSyncedAt: state.lastSyncedAt,
        loginAvailable: state.loginAvailable,
        linked: state.linked,
      },
    }),
    'PUT /api/canvas/connection': (b) => {
      if (b.token === 'bad-token-123') return { status: 409, body: { error: 'canvas_token_rejected', message: 'x' } };
      state.connected = true;
      return {
        status: 200,
        body: { connected: true, baseUrl: b.baseUrl, lastSyncedAt: null, loginAvailable: state.loginAvailable, linked: state.linked, ...switchReply() },
      };
    },
    'DELETE /api/canvas/connection': () => {
      state.connected = false;
      return { status: 204 };
    },
    'POST /api/canvas/login': () => ({
      status: 200,
      body: { authorizeUrl: `${state.loginUrl}/login/oauth2/auth?client_id=1&state=s1`, state: 's1' },
    }),
    'POST /api/canvas/login/finish': (b) => {
      if (b.code !== 'good-code') return { status: 409, body: { error: 'canvas_login_failed', message: 'x' } };
      state.connected = true;
      state.syncError = null;
      return {
        status: 200,
        body: {
          connected: true,
          baseUrl: 'https://s.instructure.com',
          lastSyncedAt: null,
          loginAvailable: state.loginAvailable,
          linked: state.linked,
          ...switchReply(),
        },
      };
    },
    'POST /api/canvas/sync': () =>
      state.syncError
        ? { status: state.syncError.status, body: { error: state.syncError.error, message: 'x' } }
        : { status: 200, body: state.preview },
    'POST /api/canvas/sync/confirm': (b) => {
      const accepted = [...state.preview.newItems, ...state.preview.skipped].filter((i) => b.accept.includes(i.key));
      for (const p of accepted) {
        state.items.push({
          id: String(nextId++),
          courseId: null,
          courseName: p.courseName,
          source: 'canvas',
          kind: p.kind as Item['kind'],
          title: p.title,
          dueAt: b.dates?.[p.key] ?? p.dueAt,
          endsAt: null,
          allDay: false,
          studyMinutes: p.kind === 'exam' ? 360 : p.kind === 'assignment' ? 120 : null,
          status: 'not_started',
        });
      }
      return { status: 200, body: { added: accepted.length, updated: state.preview.changed.length, removed: state.preview.removed.length } };
    },
    'GET /api/schedule/week': (_b, url) => {
      const from = Date.parse(url.searchParams.get('from')!);
      const until = url.searchParams.get('to');
      const to = until ? Date.parse(until) : from + Number(url.searchParams.get('days') ?? 7) * 864e5;
      return {
        status: 200,
        body: {
          from: new Date(from).toISOString(),
          to: new Date(to).toISOString(),
          items: state.items.filter((i) => i.dueAt && Date.parse(i.dueAt) >= from && Date.parse(i.dueAt) < to),
          undated: state.items.filter((i) => !i.dueAt),
          blocks: state.blocks.filter((k) => Date.parse(k.startsAt) < to && Date.parse(k.endsAt) > from),
          shortfalls: state.shortfalls,
        },
      };
    },
    'GET /api/schedule/overview': () => ({
      status: 200,
      body: { items: state.items.filter((i) => i.dueAt), undated: state.items.filter((i) => !i.dueAt), blocks: state.blocks, shortfalls: state.shortfalls },
    }),
    'DELETE /api/account': () => {
      if (state.deleteFails) return { status: 500, body: { error: 'server_error', message: 'x' } };
      state.connected = false;
      state.items = [];
      state.settings = { ...state.settings, timeZone: null }; // the next account starts without one
      return { status: 204 };
    },
    'DELETE /api/device': () => {
      if (state.logoutUnauthorized) return { status: 401, body: { error: 'unauthorized', message: 'x' } };
      if (!state.linked) return { status: 409, body: { error: 'account_not_linked', message: 'x' } };
      return { status: 204 };
    },
    'GET /api/planner/settings': () => ({ status: 200, body: state.settings }),
    'PUT /api/planner/settings': (b) => {
      state.settings = b;
      return { status: 200, body: state.settings };
    },
    'POST /api/blocks/accept': (b) => {
      const from = Date.parse(b.from);
      const to = Date.parse(b.to);
      const due = state.blocks.filter((k) => k.state === 'proposed' && Date.parse(k.startsAt) >= from && Date.parse(k.startsAt) < to);
      for (const k of due) k.state = 'accepted';
      return { status: 200, body: { accepted: due.length } };
    },
    'GET /api/courses': () => ({ status: 200, body: { courses: state.courses } }),
    'POST /api/items': (b) => {
      const item: Item = {
        id: String(nextId++),
        courseId: null,
        courseName: null,
        source: 'manual',
        status: 'not_started',
        endsAt: null,
        allDay: false,
        studyMinutes: b.kind === 'exam' ? 360 : b.kind === 'assignment' ? 120 : null,
        ...b,
      };
      state.items.push(item);
      return { status: 201, body: item };
    },
  };

  const fetchImpl = (async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const method = init.method ?? 'GET';
    const body =
      init.body instanceof FormData
        ? Object.fromEntries((init.body as unknown as { entries(): Iterable<[string, unknown]> }).entries())
        : init.body
          ? JSON.parse(String(init.body))
          : undefined;
    const auth = (init.headers as Record<string, string> | undefined)?.Authorization ?? null;
    state.calls.push({ method, path: url.pathname, query: Object.fromEntries(url.searchParams), body, auth });

    const status = /^\/api\/items\/([^/]+)\/status$/.exec(url.pathname);
    const block = /^\/api\/blocks\/([^/]+)\/(accept|reject|move)$/.exec(url.pathname);
    const patch = /^\/api\/items\/([^/]+)$/.exec(url.pathname);
    let result: { status: number; body?: unknown };
    let material: ReturnType<typeof materialRoute> = null;
    if (switched && auth !== null && auth !== `Bearer ${state.switchToken}`) {
      result = { status: 401, body: { error: 'unauthorized', message: 'x' } };
    } else if (
      (material =
        materialRoute(method, url.pathname, body, Object.fromEntries(url.searchParams)) ??
        quizRoute(method, url.pathname, body) ??
        answer(url.pathname, body) ??
        reminderRoute(method, url.pathname, body))
    ) {
      result = material;
    } else if (method === 'POST' && block) {
      const found = state.blocks.find((k) => k.id === block[1]);
      if (!found) {
        result = { status: 404, body: { error: 'not_found', message: 'nope' } };
      } else {
        if (block[2] === 'accept') found.state = 'accepted';
        else if (block[2] === 'reject') state.blocks.splice(state.blocks.indexOf(found), 1);
        else {
          const length = Date.parse(found.endsAt) - Date.parse(found.startsAt);
          found.startsAt = body.startsAt;
          found.endsAt = new Date(Date.parse(body.startsAt) + length).toISOString();
          found.state = 'accepted';
        }
        result = { status: 204 };
      }
    } else if (method === 'PATCH' && patch) {
      const item = state.items.find((i) => i.id === patch[1]);
      if (item) Object.assign(item, body);
      // Like the real server, the change re-plans: the item's suggestions come back with new ids.
      for (const k of state.blocks.filter((b) => b.itemId === patch[1])) {
        if (body.studyMinutes !== undefined) k.itemStudyMinutes = body.studyMinutes;
        if (k.state === 'proposed') k.id = `block-${nextId++}`;
      }
      result = { status: 200, body: item ?? { id: patch[1], ...body } };
    } else if (method === 'PUT' && status) {
      const item = state.items.find((i) => i.id === status[1])!;
      item.status = body.status;
      result = { status: 200, body: item };
    } else {
      const handler = routes[`${method} ${url.pathname}`];
      result = handler ? handler(body, url) : { status: 404, body: { error: 'not_found', message: 'nope' } };
    }
    return {
      ok: result.status < 400,
      status: result.status,
      json: async () => result.body,
    } as Response;
  }) as unknown as typeof fetch;

  return { state, fetchImpl };
}

export function memoryStore() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: async (k: string) => map.get(k) ?? null,
    setItem: async (k: string, v: string) => void map.set(k, v),
    removeItem: async (k: string) => void map.delete(k),
  };
}
